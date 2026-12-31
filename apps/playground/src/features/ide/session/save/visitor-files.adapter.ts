import { type NodeRuntime, isExcludedPath } from "@fukuemon/node-runtime";

import type { WriteOutcome } from "./record-saver.adapter";
import { RESTART_READ, isExcludedFromSave } from "../../../../domain/project/save-rules.logic";
import type { Instance, SessionState } from "../session-state.logic";

type WriteScope = {
  state: SessionState;
  instance: Instance;
  pending: Set<() => void>;
  touch: () => void;
};

const overlaps = (a: string, b: string) =>
  a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);

type OrderedOperation = { paths: readonly string[]; done: Promise<void>; discard: () => void };

/**
 * ファイル操作を、パスが同じか配下の関係にある前の操作が終わってから、呼んだ順に実行する。関わる操作が無ければ、呼んだ時点で実行する。
 * discard は、まだ始めていない操作を実行せずに解決する。
 */
const createWriteOrder = () => {
  const operations = new Set<OrderedOperation>();
  const run = (paths: readonly string[], operation: () => Promise<void>): Promise<void> => {
    const blockers = [...operations]
      .filter((other) => other.paths.some((a) => paths.some((b) => overlaps(a, b))))
      .map((other) => other.done);
    let discard: () => void = () => undefined;
    const result =
      blockers.length === 0
        ? operation()
        : new Promise<void>((resolve, reject) => {
            let discarded = false;
            let started = false;
            discard = () => {
              if (started) return;
              discarded = true;
              resolve();
            };
            void Promise.all(blockers)
              .then(() => {
                if (discarded) return undefined;
                started = true;
                return operation();
              })
              .then(resolve, reject);
          });
    const done = result.then(
      () => undefined,
      () => undefined,
    );
    const entry = { paths, done, discard: () => discard() };
    operations.add(entry);
    void done.then(() => operations.delete(entry));
    return result;
  };
  /** matches に当たるパスの操作が、待つ間に呼ばれたものを含めて無くなるまで待つ。 */
  const settled = async (matches: (path: string) => boolean): Promise<void> => {
    for (;;) {
      const pending = [...operations]
        .filter(({ paths }) => paths.some(matches))
        .map(({ done }) => done);
      if (pending.length === 0) return;
      await Promise.all(pending);
    }
  };
  const discard = () => {
    for (const operation of operations) operation.discard();
    operations.clear();
  };
  return { run, settled, discard };
};

const writeOrders = new WeakMap<Instance, ReturnType<typeof createWriteOrder>>();

/**
 * 単独の画面の instance で、起動し直しが読むパスへの書き込み、ディレクトリの作成、名前の変更、削除が終わるまで待つ。保存しないパスも待つ。
 * 記事の枠の instance では待たない。
 */
export const visitorWritesSettled = (instance: Instance): Promise<void> =>
  writeOrders.get(instance)?.settled((path) => !isExcludedPath(path, RESTART_READ.exclude ?? [])) ??
  Promise.resolve();

/**
 * 訪問者のファイル操作を包む。保存しないパス以外の操作は、呼んだ時点で保存待ちにし、終わった後に変更を数えて保存を予約する。
 * 書き込みの完了前に先行の保存が通っても、実行中の操作が終わるまで保存待ちを戻さない。
 */
const trackWrite =
  <A extends unknown[]>(
    scope: WriteScope,
    operation: (...args: A) => Promise<void>,
    pathsOf: (...args: A) => readonly string[],
    options?: {
      failedPathOf?: (...args: A) => string;
      onSuccess?: (...args: A) => void;
    },
  ) =>
  (...args: A) => {
    const { state, instance, pending, touch } = scope;
    const isActive = () => state.current === instance && !instance.disposed;
    touch();
    const tracked = isActive() && !pathsOf(...args).every(isExcludedFromSave);
    if (!tracked) return operation(...args);
    const finish = state.recordSaver.beginWrite(options?.failedPathOf?.(...args));
    const settleWrite = (outcome: WriteOutcome) => {
      pending.delete(cancel);
      finish(outcome);
    };
    const cancel = () => settleWrite("cancelled");
    pending.add(cancel);
    let result: Promise<void>;
    try {
      result = operation(...args);
    } catch (error) {
      settleWrite("failed");
      throw error;
    }
    return result.then(
      () => {
        const active = isActive();
        settleWrite(active ? "succeeded" : "cancelled");
        if (active) {
          options?.onSuccess?.(...args);
          instance.requestSave();
        }
      },
      (error: unknown) => {
        settleWrite(isActive() ? "failed" : "cancelled");
        throw error;
      },
    );
  };

/**
 * 画面に渡すファイル操作。訪問者の操作を通る関数を包み、操作の後の変更から保存する。印は、包んだ実行環境の instance にだけ付ける。
 * 単独の画面では、同じパスか配下の関係にあるパスへの書き込み、ディレクトリの作成、名前の変更、削除を、呼んだ順に 1 つずつ実行する。記事の枠では、createWorkspaceFiles が書き込みを並べる。
 */
export const forVisitor = (
  state: SessionState,
  instance: Instance,
  files: NodeRuntime["files"],
): { files: NodeRuntime["files"]; editorFiles: NodeRuntime["files"] } => {
  const { recordSaver } = state;
  const pending = new Set<() => void>();
  const previousCancel = instance.cancelPendingWrites;
  instance.cancelPendingWrites = () => {
    previousCancel();
    for (const cancel of pending) cancel();
  };
  const touch = () => {
    instance.touched = true;
    if (state.current === instance && !instance.disposed) state.visitorActed = true;
  };
  const scope = { state, instance, pending, touch };
  let { write, createDirectory, rename, remove } = files;
  // constraint: 記事の枠でも並べると、終わらない書き込みの後の削除と名前の変更が終わらなくなる
  if (!state.embedded) {
    const order = createWriteOrder();
    writeOrders.set(instance, order);
    const cancelTracked = instance.cancelPendingWrites;
    instance.cancelPendingWrites = () => {
      cancelTracked();
      order.discard();
    };
    write = (path, contents) => order.run([path], () => files.write(path, contents));
    createDirectory = (path) => order.run([path], () => files.createDirectory(path));
    rename = (from, to) => order.run([from, to], () => files.rename(from, to));
    remove = (path) => order.run([path], () => files.remove(path));
  }
  const visitorFiles: NodeRuntime["files"] = {
    ...files,
    // constraint: ツリーからの新規作成は、失敗したときにエディタへ開かないので、失敗を保持しない
    write: trackWrite(scope, write, (path) => [path]),
    createDirectory: trackWrite(scope, createDirectory, (path) => [path]),
    rename: trackWrite(scope, rename, (from, to) => [from, to], {
      onSuccess: (from) => recordSaver.clearFailedWrite(from),
    }),
    remove: trackWrite(scope, remove, (path) => [path], {
      onSuccess: (path) => recordSaver.clearFailedWrite(path),
    }),
  };
  const editorFiles: NodeRuntime["files"] = {
    ...visitorFiles,
    // constraint: エディタからの書き込みは、失敗したときに未反映の入力が画面に残るので、パスごとに失敗を保持する
    write: trackWrite(scope, write, (path) => [path], {
      failedPathOf: (path) => path,
    }),
  };
  return {
    files: visitorFiles,
    editorFiles,
  };
};
