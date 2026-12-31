import { type NodeRuntime, isExcludedPath } from "@fukuemon/node-runtime";

import type { WriteOutcome } from "./record-saver.adapter";
import { RESTART_READ, isExcludedFromSave } from "../../../../domain/project/save-rules.logic";
import type { Instance, SessionState } from "../session-state.logic";
import { createWriteOrder } from "./write-order.adapter";

type WriteScope = {
  state: SessionState;
  instance: Instance;
  pending: Set<() => void>;
  touch: () => void;
};

const writeOrders = new WeakMap<Instance, ReturnType<typeof createWriteOrder>>();

/**
 * 単独の画面の instance で、起動し直しが読むパスへの書き込み、ディレクトリの作成、名前の変更、削除が終わるまで待つ。保存しないパスも待つ。
 * 記事の枠の instance では待たない。
 */
export const visitorWritesSettled = (instance: Instance): Promise<void> =>
  writeOrders.get(instance)?.settled((path) => !isExcludedPath(path, RESTART_READ.exclude ?? [])) ??
  Promise.resolve();

const discardCounts = new WeakMap<NodeRuntime["files"], () => number>();

/** 単独の画面の files で、起動し直しと初期の状態に戻すときに操作を捨てた回数を返す。ほかの files では 0 を返す。 */
export const visitorDiscardCount = (files: NodeRuntime["files"]): number =>
  discardCounts.get(files)?.() ?? 0;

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
      /** 操作を呼んだ時点で呼び、返す関数を成功の後に呼ぶ。 */
      accept?: (...args: A) => () => void;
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
    const onSuccess = options?.accept?.(...args);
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
          onSuccess?.();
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
 * 単独の画面では、同じパスか配下の関係にあるパスへの書き込み、ディレクトリの作成、名前の変更、削除を、呼んだ順に 1 つずつ実行する。editorFiles の read は、先に呼んだそれらの操作の後に実行する。
 * 記事の枠では、createWorkspaceFiles が書き込みを並べる。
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
  let { read, write, createDirectory, rename, remove } = files;
  let discards = 0;
  // constraint: 記事の枠でも並べると、終わらない書き込みの後の削除と名前の変更が終わらなくなる
  if (!state.embedded) {
    const order = createWriteOrder();
    writeOrders.set(instance, order);
    const cancelTracked = instance.cancelPendingWrites;
    instance.cancelPendingWrites = () => {
      cancelTracked();
      discards += 1;
      order.discard();
    };
    read = (path) => {
      // constraint: 順番に足さない。足すと、後の書き込みと起動し直しが読み込みを待つ
      const waiting = order.waitingFor([path]);
      return waiting ? waiting.then(() => files.read(path)) : files.read(path);
    };
    write = (path, contents) => order.run([path], () => files.write(path, contents));
    createDirectory = (path) => order.run([path], () => files.createDirectory(path));
    rename = (from, to) => order.run([from, to], () => files.rename(from, to));
    remove = (path) => order.run([path], () => files.remove(path));
  }
  // constraint: 単独の画面だけ、呼んだ時点より後の書き込みの失敗を残す。記事の枠は構造の操作と書き込みを並べないので、全て外す
  const clearingFailedWrite = (path: string) => {
    const boundary = state.embedded ? undefined : recordSaver.writeBoundary();
    return () => recordSaver.clearFailedWrite(path, boundary);
  };
  const visitorFiles: NodeRuntime["files"] = {
    ...files,
    // constraint: ツリーからの新規作成は、失敗したときにエディタへ開かないので、失敗を保持しない
    write: trackWrite(scope, write, (path) => [path]),
    createDirectory: trackWrite(scope, createDirectory, (path) => [path]),
    rename: trackWrite(scope, rename, (from, to) => [from, to], {
      accept: clearingFailedWrite,
    }),
    remove: trackWrite(scope, remove, (path) => [path], {
      accept: clearingFailedWrite,
    }),
  };
  const editorFiles: NodeRuntime["files"] = {
    ...visitorFiles,
    read,
    // constraint: エディタからの書き込みは、失敗したときに未反映の入力が画面に残るので、パスごとに失敗を保持する
    write: trackWrite(scope, write, (path) => [path], {
      failedPathOf: (path) => path,
    }),
  };
  discardCounts.set(visitorFiles, () => discards);
  return {
    files: visitorFiles,
    editorFiles,
  };
};
