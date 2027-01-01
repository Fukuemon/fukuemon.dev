import type { NodeRuntime, Store } from "@fukuemon/node-runtime";

import {
  type PendingReset,
  type ResetFailure,
  createPendingReset,
} from "../../../shared/store/pending-reset";
import { type WritableStore, createStore } from "../../../shared/store/store";
import { SQL_PANE_QUERY } from "./messages.logic";
import { createDraftFiles } from "./save/draft-files.adapter";

type FileOperation = (files: NodeRuntime["files"]) => Promise<void>;
/** path は、失敗の知らせに出すパスである。名前の変更では、変える前のパスである。 */
type PendingOperation = { path: string; isWrite?: boolean; apply: FileOperation };

/** Node の画面の確定待ち。確定待ちの間に画面が読み書きするファイルと SQL を持つ。 */
export type NodePendingReset = PendingReset & {
  /** 確定待ちの間だけある、初期ファイルの写し。書き換える操作は確定のきっかけになり、戻した後のファイルにも当てる。 */
  files: Store<NodeRuntime["files"] | undefined>;
  /** 確定待ちの間だけある、SQL の入力欄に出す SQL。 */
  sqlQuery: Store<string | undefined>;
  /** 確定待ちの間の SQL の入力欄の入力。確定のきっかけになる。 */
  setSqlQuery: (sql: string) => void;
  /** 最後の確定で、戻した後のファイルに当てられなかった書き換えのパス。次の確定待ちを始めると空になる。 */
  failedPaths: WritableStore<readonly string[]>;
  /** 最後の確定で起動し直した実行環境の起動の Promise。入力を受けるペインは、この Promise を待たない。 */
  launched: Store<Promise<unknown> | undefined>;
};

/**
 * Node の画面の確定待ちを作る。reset は今の「初期の状態に戻す」、discard はページを離れるときの削除である。
 * 確定の後に、確定待ちの間の書き換えを currentFiles のファイルと SQL の入力欄に当てる。
 * currentFiles が無い（起動できなかった）ときは、書き換えを当てた表を keepDraft に渡す。
 */
export function createNodePendingReset({
  initialFiles,
  isDirty,
  judge,
  reset,
  discard,
  currentFiles,
  applySql,
  keepDraft = async () => undefined,
  currentRuntime,
  failureOf,
}: {
  initialFiles: Readonly<Record<string, string>>;
  isDirty: () => boolean;
  judge?: () => Promise<void> | undefined;
  reset: () => Promise<void>;
  discard: () => Promise<void>;
  currentFiles: () => Promise<NodeRuntime["files"] | undefined>;
  applySql: (sql: string) => void;
  keepDraft?: (draft: NodeRuntime["files"]) => Promise<void>;
  currentRuntime?: () => Promise<unknown>;
  failureOf?: () => ResetFailure;
}): NodePendingReset {
  const files = createStore<NodeRuntime["files"] | undefined>(undefined);
  const sqlQuery = createStore<string | undefined>(undefined);
  const launched = createStore<Promise<unknown> | undefined>(undefined);
  const failedPaths = createStore<readonly string[]>([]);
  let operations: PendingOperation[] = [];
  let draft: NodeRuntime["files"] | undefined;
  /** 確定の途中に当てられなかったパス。 */
  let unapplied: readonly string[] = [];
  /** 書き換えを順に当て、当てられなかったパスを最初に失敗した順で返す。書き込みの失敗は、後の同じパスへの書き込みが成功すると外す。 */
  const applyOperations = async (target: NodeRuntime["files"]) => {
    const failedOrder = new Set<string>();
    const failedWrites = new Set<string>();
    const failedOthers = new Set<string>();
    // constraint: 当てている間に足された書き換えも、順に当てる
    for (let next = operations.shift(); next; next = operations.shift()) {
      const { path, isWrite, apply } = next;
      try {
        await apply(target);
        if (isWrite) failedWrites.delete(path);
      } catch (error) {
        console.error("確定待ちの間の書き換えを当てられない", error);
        failedOrder.add(path);
        (isWrite ? failedWrites : failedOthers).add(path);
      }
    }
    return [...failedOrder].filter((path) => failedWrites.has(path) || failedOthers.has(path));
  };
  /** 確定待ちの間に訪問者が替えた SQL。 */
  const typedSql = () => {
    const sql = sqlQuery.getSnapshot();
    return sql === SQL_PANE_QUERY ? undefined : sql;
  };
  /** 起動できなかったときは、待つ間に足された書き換えと SQL も残るまで、保存を繰り返す。 */
  const keepEdits = async () => {
    if (!draft) return;
    let count: number;
    let sql: string | undefined;
    do {
      count = operations.length;
      sql = typedSql();
      if (sql !== undefined) applySql(sql);
      await keepDraft(draft);
    } while (operations.length !== count || typedSql() !== sql);
  };

  const pending = createPendingReset({
    isDirty,
    ...(judge && { judge }),
    ...(failureOf && { failureOf }),
    apply: async ({ leaving }) => {
      if (leaving) {
        await discard();
        return;
      }
      await reset();
      launched.set(currentRuntime?.());
      if (operations.length === 0 && typedSql() === undefined) return;
      const target = await currentFiles();
      if (!target) {
        await keepEdits();
        return;
      }
      const failed = await applyOperations(target);
      // constraint: SQL は書き換えを当てた後に移す。当てる間の入力も残すためである
      const sql = typedSql();
      if (sql !== undefined) applySql(sql);
      unapplied = failed;
    },
    onStart: () => {
      unapplied = [];
      failedPaths.set([]);
      operations = [];
      const table = createDraftFiles(initialFiles).files;
      draft = table;
      const record = async (path: string, apply: FileOperation, isWrite = false) => {
        await apply(table);
        operations.push({ path, isWrite, apply });
        void pending.commit();
      };
      files.set({
        ...table,
        write: (path, contents) => record(path, (target) => target.write(path, contents), true),
        createDirectory: (path) => record(path, (target) => target.createDirectory(path)),
        rename: (from, to) => record(from, (target) => target.rename(from, to)),
        remove: (path) => record(path, (target) => target.remove(path)),
      });
      sqlQuery.set(SQL_PANE_QUERY);
    },
    onEnd: () => {
      // constraint: state が none になる前に入れる。途中の知らせを消した後に、当てられなかった知らせを出すためである
      failedPaths.set(unapplied);
      operations = [];
      draft = undefined;
      files.set(undefined);
      sqlQuery.set(undefined);
    },
  });

  return {
    ...pending,
    files,
    sqlQuery,
    launched,
    failedPaths,
    setSqlQuery: (sql) => {
      if (sql === sqlQuery.getSnapshot()) return;
      sqlQuery.set(sql);
      void pending.commit();
    },
  };
}
