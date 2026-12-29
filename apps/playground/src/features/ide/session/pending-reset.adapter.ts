import type { NodeRuntime, Store } from "@fukuemon/node-runtime";

import { type PendingReset, createPendingReset } from "../../../shared/store/pending-reset";
import { createStore } from "../../../shared/store/store";
import { SQL_PANE_QUERY } from "./messages.logic";
import { createDraftFiles } from "./save/draft-files.adapter";

type FileOperation = (files: NodeRuntime["files"]) => Promise<void>;

/** Node の画面の確定待ち。確定待ちの間に画面が読み書きするファイルと SQL を持つ。 */
export type NodePendingReset = PendingReset & {
  /** 確定待ちの間だけある、初期ファイルの写し。書き換える操作は確定のきっかけになり、戻した後のファイルにも当てる。 */
  files: Store<NodeRuntime["files"] | undefined>;
  /** 確定待ちの間だけある、SQL の入力欄に出す SQL。 */
  sqlQuery: Store<string | undefined>;
  /** 確定待ちの間の SQL の入力欄の入力。確定のきっかけになる。 */
  setSqlQuery: (sql: string) => void;
};

/**
 * Node の画面の確定待ちを作る。reset は今の「初期の状態に戻す」、discard はページを離れるときの削除である。
 * 確定の後に、確定待ちの間の書き換えを currentFiles のファイルと SQL の入力欄に当てる。
 */
export function createNodePendingReset({
  initialFiles,
  isDirty,
  reset,
  discard,
  currentFiles,
  applySql,
}: {
  initialFiles: Readonly<Record<string, string>>;
  isDirty: () => boolean;
  reset: () => Promise<void>;
  discard: () => Promise<void>;
  currentFiles: () => Promise<NodeRuntime["files"] | undefined>;
  applySql: (sql: string) => void;
}): NodePendingReset {
  const files = createStore<NodeRuntime["files"] | undefined>(undefined);
  const sqlQuery = createStore<string | undefined>(undefined);
  let operations: FileOperation[] = [];

  const pending = createPendingReset({
    isDirty,
    apply: async ({ leaving }) => {
      if (leaving) {
        await discard();
        return;
      }
      await reset();
      const sql = sqlQuery.getSnapshot();
      if (sql !== undefined && sql !== SQL_PANE_QUERY) applySql(sql);
      if (operations.length === 0) return;
      const target = await currentFiles();
      if (!target) return;
      // constraint: 当てている間に足された書き換えも、順に当てる
      for (let next = operations.shift(); next; next = operations.shift()) {
        await next(target).catch((error: unknown) => {
          console.error("確定待ちの間の書き換えを当てられない", error);
        });
      }
    },
    onStart: () => {
      operations = [];
      const draft = createDraftFiles(initialFiles).files;
      const record = async (operation: FileOperation) => {
        await operation(draft);
        operations.push(operation);
        void pending.commit();
      };
      files.set({
        ...draft,
        write: (path, contents) => record((target) => target.write(path, contents)),
        createDirectory: (path) => record((target) => target.createDirectory(path)),
        rename: (from, to) => record((target) => target.rename(from, to)),
        remove: (path) => record((target) => target.remove(path)),
      });
      sqlQuery.set(SQL_PANE_QUERY);
    },
    onEnd: () => {
      operations = [];
      files.set(undefined);
      sqlQuery.set(undefined);
    },
  });

  return {
    ...pending,
    files,
    sqlQuery,
    setSqlQuery: (sql) => {
      if (sql === sqlQuery.getSnapshot()) return;
      sqlQuery.set(sql);
      void pending.commit();
    },
  };
}
