import type { NodeRuntime } from "@fukuemon/node-runtime";

import type { WriteOutcome } from "./record-saver.adapter";
import { isExcludedFromSave } from "../../../../domain/project/save-rules.logic";
import type { Instance, SessionState } from "../session-state.logic";

type WriteScope = {
  state: SessionState;
  instance: Instance;
  pending: Set<() => void>;
  touch: () => void;
};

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

/** 画面に渡すファイル操作。訪問者の操作を通る関数を包み、操作の後の変更から保存する。印は、包んだ実行環境の instance にだけ付ける。 */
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
  const visitorFiles: NodeRuntime["files"] = {
    ...files,
    // constraint: ツリーからの新規作成は、失敗したときにエディタへ開かないので、失敗を保持しない
    write: trackWrite(scope, files.write, (path) => [path]),
    createDirectory: trackWrite(scope, files.createDirectory, (path) => [path]),
    rename: trackWrite(scope, files.rename, (from, to) => [from, to], {
      onSuccess: (from) => recordSaver.clearFailedWrite(from),
    }),
    remove: trackWrite(scope, files.remove, (path) => [path], {
      onSuccess: (path) => recordSaver.clearFailedWrite(path),
    }),
  };
  const editorFiles: NodeRuntime["files"] = {
    ...visitorFiles,
    // constraint: エディタからの書き込みは、失敗したときに未反映の入力が画面に残るので、パスごとに失敗を保持する
    write: trackWrite(scope, files.write, (path) => [path], {
      failedPathOf: (path) => path,
    }),
  };
  return {
    files: visitorFiles,
    editorFiles,
  };
};
