import type { WorkerSqlDatabase } from "@fukuemon/sql-runtime/worker";

import { SQL_PANE_QUERY } from "./messages.logic";
import { launch } from "./runtime-launch.adapter";
import { RESTART_READ, filesForRestart } from "./save-rules.logic";
import { READ_TIMEOUT_MS, attachSaveWatch } from "./save-watch.adapter";
import type { Instance, RuntimeResult, SessionState } from "./session-state.logic";

import { withTimeout } from "./with-timeout.adapter";
import type { WritableStore } from "../../shared/store/store";

type Prepared = { files: Readonly<Record<string, string>>; touched: boolean };

/**
 * 今の実行環境を破棄し、prepare が返すファイルで起動し直す。起動し直している間は busy にし、busy の間に呼ばれたときは何もしない。
 * before は、今の実行環境の保存を止めた後、prepare の前に呼ぶ。失敗したときは起動し直さない。
 */
const relaunch = async (
  state: SessionState,
  runtimeStore: WritableStore<Promise<RuntimeResult>>,
  prepare: (old: Instance) => Promise<Prepared>,
  autoStart: boolean,
  before: (old: Instance) => Promise<void> = async () => undefined,
) => {
  const { busy, commandFailed, recordSaver } = state;
  if (busy.getSnapshot()) return;
  busy.set(true);
  try {
    // constraint: 起動の途中で破棄すると、後から起動した実行環境が残る。起動を待ってから破棄する
    await runtimeStore.getSnapshot();
    const old = state.current;
    old.stopSaving();
    await before(old);
    commandFailed.set(false);
    const { files, touched } = await prepare(old);
    state.bootFiles = files;
    old.disposed = true;
    old.cancelPendingWrites();
    recordSaver.clearFailedWrites();
    await old.runtime?.dispose().catch((error: unknown) => {
      console.error("実行環境を破棄できない", error);
    });
    const next = launch(state, state.bootFiles, { autoStart, touched });
    runtimeStore.set(next);
    await next;
  } finally {
    busy.set(false);
  }
};

/**
 * 起動し直す直前の変更も残すため、作業ディレクトリを読んで保存してから、読んだファイルを返す。読めないときは、最後に読めたファイルか前に起動したときのファイルを返す。
 * 読めなかった案内は読み始めるときに消し、続けて読めなかったときも出し直す。
 */
const readWorkdir = async (state: SessionState, old: Instance): Promise<Prepared> => {
  const { recordSaver, restartReadFailed } = state;
  if (!old.runtime) {
    recordSaver.rewriteIfUnsaved();
    return { files: state.bootFiles, touched: old.touched };
  }
  restartReadFailed.set(false);
  const readAt = recordSaver.changeCount();
  try {
    const entries = await withTimeout(old.runtime.files.readAll(RESTART_READ), READ_TIMEOUT_MS);
    const files = filesForRestart(entries);
    state.lastRead = files;
    if (old.touched) recordSaver.persist({ kind: "read", entries }, readAt);
    return { files, touched: old.touched };
  } catch (error) {
    console.error("起動し直す前に作業ディレクトリを読めない", error);
    restartReadFailed.set(true);
    recordSaver.rewriteIfUnsaved();
    return { files: state.lastRead ?? state.bootFiles, touched: old.touched };
  }
};

/**
 * DB と保存したファイルを消す。消せなかったときは、待っていた保存を捨てたので、前の実行環境で今の中身の保存を始めてから失敗する。
 * 保存のための読み込みは待たない。待つと、読み込みが終わるまで busy が戻らない。
 */
const clearSaved = async (
  state: SessionState,
  database: WorkerSqlDatabase | undefined,
  old: Instance,
) => {
  try {
    await database?.clear();
    await state.recordSaver.clear();
  } catch (error) {
    if (old.runtime) attachSaveWatch(state, old, old.runtime, { saveNow: old.touched });
    throw error;
  }
};

/** 画面の状態を初期に戻し、初期ファイルを返す。戻す前に替えた SQL は、最初の SQL で上書きしたので保存しない。 */
const toInitialState = async (state: SessionState): Promise<Prepared> => {
  const { versionChanged, restartReadFailed, sqlQuery, sqlResets } = state;
  state.lastRead = undefined;
  versionChanged.set(false);
  restartReadFailed.set(false);
  sqlQuery.set(SQL_PANE_QUERY);
  sqlResets.set(sqlResets.getSnapshot() + 1);
  state.sqlChangedWhileRelaunching = false;
  state.visitorActed = false;
  return { files: state.project.files, touched: false };
};

/** 作業ディレクトリのファイルを読んでから、実行環境を起動し直す。起動のコマンドは実行しない。 */
export const restartWithWorkdir = (
  state: SessionState,
  runtimeStore: WritableStore<Promise<RuntimeResult>>,
) => relaunch(state, runtimeStore, (old) => readWorkdir(state, old), false);

/** DB と保存したファイルを消し、初期ファイルで起動し直す。起動のコマンドも実行する。消せないときは失敗し、起動し直さない。 */
export const resetToInitial = (
  state: SessionState,
  runtimeStore: WritableStore<Promise<RuntimeResult>>,
  database: WorkerSqlDatabase | undefined,
) =>
  relaunch(
    state,
    runtimeStore,
    () => toInitialState(state),
    true,
    (old) => clearSaved(state, database, old),
  );
