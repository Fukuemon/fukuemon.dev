import { ReadLimitError } from "@fukuemon/node-runtime";
import type { WorkerSqlDatabase } from "@fukuemon/sql-runtime/worker";

import {
  type DraftTable,
  type RecordedDraftEdit,
  createDraftTable,
  editPaths,
  replayDraftEdits,
} from "../save/draft-table.logic";
import { SQL_PANE_QUERY } from "../messages.logic";
import { bootEmbedded, createInstance, disposeWithTimeout, launch } from "./runtime-launch.adapter";
import {
  RESTART_READ,
  SAVE_READ,
  filesForRestart,
  hasDroppedSaveFile,
  isExcludedFromSave,
} from "../../../../domain/project/save-rules.logic";
import { READ_TIMEOUT_MS, attachSaveWatch } from "../save/save-watch.adapter";
import type { Instance, RuntimeResult, SessionState } from "../session-state.logic";
import { forVisitor, visitorWritesSettled } from "../save/visitor-files.adapter";
import { withTimeout } from "./with-timeout.adapter";
import type { WritableStore } from "../../../../shared/store/store";
import { resetNeedsConfirm } from "../../../../shared/store/pending-reset";
import { isSaveConflict } from "../../../../infrastructure/persistence/workspace";

type Prepared = { files: Readonly<Record<string, string>>; touched: boolean };

const hasSavableEdit = (edits: readonly RecordedDraftEdit[]): boolean =>
  edits.some(
    ({ edit, timing }) => timing !== "before-read" && !editPaths(edit).every(isExcludedFromSave),
  );

/** 読み込みの間の操作が触ったパスのうち、保存するもの。監視を止めていた間の変更を、未保存の印に残すためである。 */
const savablePaths = (edits: readonly RecordedDraftEdit[]): string[] =>
  edits
    .filter(({ timing }) => timing !== "before-read")
    .flatMap(({ edit }) => editPaths(edit))
    .filter((path) => !isExcludedFromSave(path));

/** 起動失敗後など、実行環境が無い状態で表に待っている書き換えを保存する。 */
const saveDraftBeforeRelaunch = async (state: SessionState, old: Instance) => {
  const { draft, recordSaver } = state;
  if (!draft || !old.touched) {
    recordSaver.rewriteIfUnsaved();
    return;
  }
  const readAt = recordSaver.changeCount();
  try {
    const entries = await draft.files.readAll(SAVE_READ);
    state.lastRead = filesForRestart(entries);
    recordSaver.persist({ kind: "read", entries }, readAt);
  } catch (error) {
    if (error instanceof ReadLimitError) {
      recordSaver.persist({ kind: "over-limit" }, readAt);
      return;
    }
    console.error("起動し直す前にファイルの表を読めない", error);
    recordSaver.rewriteIfUnsaved();
  }
};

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

/** 記事の枠で書き込み先を表へ戻し、新しい instance で起動し直す。破棄と起動の間の編集も表に入る。 */
const restartEmbedded = async (
  state: SessionState,
  runtimeStore: WritableStore<Promise<RuntimeResult>>,
) => {
  const { busy, commandFailed, recordSaver, restartWarning, draft, workspaceFiles } = state;
  if (!draft || !workspaceFiles || busy.getSnapshot()) return;
  busy.set(true);
  try {
    await runtimeStore.getSnapshot();
    const old = state.current;
    if (!old.runtime) {
      await saveDraftBeforeRelaunch(state, old);
      old.stopSaving();
      commandFailed.set(false);
      restartWarning.set(undefined);
      old.disposed = true;
      old.cancelPendingWrites();
      recordSaver.clearFailedWrites();
      const nextInstance = createInstance(state, { touched: old.touched });
      state.current = nextInstance;
      workspaceFiles.switchTo(forVisitor(state, nextInstance, draft.files));
      attachSaveWatch(state, nextInstance, draft.files);
      state.workspace.set({
        files: workspaceFiles.files,
        editorFiles: workspaceFiles.editorFiles,
        log: nextInstance.log.log,
        terminal: nextInstance.log.terminal,
      });
      const next = bootEmbedded(state, nextInstance);
      runtimeStore.set(next);
      await next;
      return;
    }

    const wasTouched = old.touched;
    const stopRefusing = workspaceFiles.refuseStructuralEdits();
    try {
      let recorder = workspaceFiles.recordEdits();
      old.stopSaving();
      commandFailed.set(false);
      restartWarning.set(undefined);
      let readAt = recordSaver.changeCount();
      const readStartedAt = Date.now();
      const remainingReadMs = () => readStartedAt + READ_TIMEOUT_MS - Date.now();
      let files: Readonly<Record<string, string>>;
      let droppedSaveFile = false;
      try {
        let entries = await withTimeout(old.runtime.files.readAll(RESTART_READ), READ_TIMEOUT_MS);
        while (recorder.hasStructuralEdits()) {
          const waitBudget = remainingReadMs();
          if (waitBudget <= 0) break;
          const pending = recorder.pendingStructural();
          if (pending.length > 0) {
            const waited = await withTimeout(Promise.all(pending), waitBudget)
              .then(() => true)
              .catch(() => false);
            if (!waited) break;
          }
          const readBudget = remainingReadMs();
          if (readBudget <= 0) break;
          const nextRecorder = workspaceFiles.recordEdits();
          const nextReadAt = recordSaver.changeCount();
          try {
            entries = await withTimeout(old.runtime.files.readAll(RESTART_READ), readBudget);
            recorder.stop();
            recorder = nextRecorder;
            readAt = nextReadAt;
          } catch (retryError) {
            nextRecorder.stop();
            console.error("起動し直す前の読み直しに失敗した", retryError);
            break;
          }
        }
        droppedSaveFile = hasDroppedSaveFile(entries);
        files = filesForRestart(entries);
        state.lastRead = files;
        if (wasTouched) recordSaver.persist({ kind: "read", entries }, readAt);
      } catch (error) {
        console.error("起動し直す前に作業ディレクトリを読めない", error);
        restartWarning.set("read-failed");
        recordSaver.rewriteIfUnsaved();
        files = state.lastRead ?? state.bootFiles;
      }
      // constraint: 読み込み終えてから書き込み先を表へ戻すまで await を挟まない。挟むと、その間の編集が失われる
      const edits = recorder.stop();
      let nextTable: DraftTable;
      try {
        nextTable = (state.replayEdits ?? replayDraftEdits)(createDraftTable(files), edits);
      } catch (error) {
        attachSaveWatch(state, old, old.runtime.files, { saveNow: old.touched });
        throw error;
      }
      workspaceFiles.discardPendingWrites();
      const hasNewEdit = edits.some(({ timing }) => timing !== "before-read");
      const nextInstance = createInstance(state, { touched: old.touched || hasNewEdit });
      state.current = nextInstance;
      workspaceFiles.switchTo(forVisitor(state, nextInstance, draft.files));
      draft.replace(nextTable);
      old.disposed = true;
      old.cancelPendingWrites();
      recordSaver.clearFailedWrites();
      if (hasSavableEdit(edits)) recordSaver.noteChange(savablePaths(edits));
      const skipSaveNow = droppedSaveFile && recordSaver.overLimit.getSnapshot();
      const saveNow = nextInstance.touched && recordSaver.savePending.getSnapshot() && !skipSaveNow;
      attachSaveWatch(state, nextInstance, draft.files, { saveNow });
      state.workspace.set({
        files: workspaceFiles.files,
        editorFiles: workspaceFiles.editorFiles,
        log: nextInstance.log.log,
        terminal: nextInstance.log.terminal,
      });
      old.unregisterBridge();
      await disposeWithTimeout(old.runtime, "実行環境を破棄できない");
      const next = bootEmbedded(state, nextInstance, { skipSaveNow });
      runtimeStore.set(next);
      await next;
    } finally {
      stopRefusing();
    }
  } finally {
    busy.set(false);
  }
};

/**
 * 起動し直す直前の変更も残すため、待っている書き込みを READ_TIMEOUT_MS まで待ち、作業ディレクトリを読んで保存してから、読んだファイルを返す。読めないときは、最後に読めたファイルか前に起動したときのファイルを返す。
 * 読めたが書き込みが上限で終わらないときは write-unfinished の案内を、読めないときは read-failed の案内を出す。
 * 案内は読み始めるときに消し、続けて同じ案内になるときも出し直す。
 */
const readWorkdir = async (state: SessionState, old: Instance): Promise<Prepared> => {
  const { recordSaver, restartWarning } = state;
  if (!old.runtime) {
    recordSaver.rewriteIfUnsaved();
    return { files: state.bootFiles, touched: old.touched };
  }
  restartWarning.set(undefined);
  const written = await withTimeout(visitorWritesSettled(old), READ_TIMEOUT_MS).then(
    () => true,
    (error: unknown) => {
      console.error("起動し直す前の書き込みが終わらない", error);
      return false;
    },
  );
  const readAt = recordSaver.changeCount();
  try {
    const entries = await withTimeout(old.runtime.files.readAll(RESTART_READ), READ_TIMEOUT_MS);
    const files = filesForRestart(entries);
    state.lastRead = files;
    if (old.touched) recordSaver.persist({ kind: "read", entries }, readAt);
    if (!written) restartWarning.set("write-unfinished");
    return { files, touched: old.touched };
  } catch (error) {
    console.error("起動し直す前に作業ディレクトリを読めない", error);
    restartWarning.set("read-failed");
    recordSaver.rewriteIfUnsaved();
    return { files: state.lastRead ?? state.bootFiles, touched: old.touched };
  }
};

/** DB のロックを取る。ほかのタブが使っているときは失敗する。 */
const claimDatabase = async (database: WorkerSqlDatabase) => {
  const refused = await database.claim();
  if (refused) throw new Error(refused.message);
};

/**
 * DB と保存したファイルを消す。消せなかったときは、待っていた保存を捨てたので、前の実行環境（起動前は表）で今の中身の保存を始めてから失敗する。
 * 保存のための読み込みは待たない。待つと、読み込みが終わるまで busy が戻らない。
 * guard は DB を消す直前に呼ぶ。投げると消さない。
 * 別のタブが保存したレコードがあるときは、discardOtherTabs でなければ何も消さず、resetNeedsConfirm で失敗する。
 * DB を消す前に Node と DB の間のつなぎを外し、消せなかったときは張り直す。
 */
const clearSaved = async (
  state: SessionState,
  database: WorkerSqlDatabase | undefined,
  old: Instance,
  guard: () => void = () => undefined,
  discardOtherTabs = false,
) => {
  let unlinked = false;
  try {
    // constraint: ロックを取る待ちは guard の前に置く。取った直後に読み直した印を、guard が確かめる
    if (database && !database.claimed()) await claimDatabase(database);
    if (!discardOtherTabs && (await state.recordSaver.changedElsewhere())) throw resetNeedsConfirm;
    // constraint: guard と clear の間に await を挟まない。挟むと、その間の書き込みを確かめずに消す
    guard();
    // constraint: つないだまま消すと、開いたままの接続の続きの SQL が、作り直した DB か消せなかった DB で、外の文として確定する
    if (database) {
      old.unregisterBridge();
      unlinked = true;
    }
    await database?.clear();
    await state.recordSaver.clear({ force: discardOtherTabs });
  } catch (error) {
    if (unlinked && old.runtime) {
      old.unregisterBridge = state.bridge.register("node", old.runtime);
    }
    const target = old.runtime?.files ?? state.draft?.files;
    if (target) attachSaveWatch(state, old, target, { saveNow: old.touched });
    // constraint: 確かめた後に別のタブが保存したときも、確認を出す
    throw isSaveConflict(error) ? resetNeedsConfirm : error;
  }
};

/** 保存を止め、DB と保存したファイルを消す。起動し直さないので、ページを離れる直前に呼ぶ。 */
export const discardSaved = async (
  state: SessionState,
  database: WorkerSqlDatabase | undefined,
  guard?: () => void,
) => {
  const old = state.current;
  old.stopSaving();
  await clearSaved(state, database, old, guard);
};

/** SQL のリセット回数を増やす。枠では、書き込み先と表を替えた後の同じ同期区間で呼ぶ。 */
const bumpSqlResets = (state: SessionState) => {
  state.sqlResets.set(state.sqlResets.getSnapshot() + 1);
};

/** 画面の状態を初期に戻す（sqlResets の増加を除く）。戻す前に替えた SQL は、最初の SQL で上書きしたので保存しない。 */
const resetViewState = (state: SessionState) => {
  const { versionChanged, restartWarning, sqlQuery } = state;
  state.lastRead = undefined;
  versionChanged.set(false);
  restartWarning.set(undefined);
  sqlQuery.set(SQL_PANE_QUERY);
  state.sqlChangedWhileRelaunching = false;
  state.visitorActed = false;
};

/** 画面の状態を初期に戻し、初期ファイルを返す。トップレベルの初期の状態に戻す操作が使う。 */
const toInitialState = async (state: SessionState): Promise<Prepared> => {
  resetViewState(state);
  bumpSqlResets(state);
  return { files: state.project.files, touched: false };
};

/** 記事の枠で初期の状態に戻す。起動の前と起動に失敗した後は起動せず表だけを戻し、起動の後は起動のコマンドを実行せず実行待ちにする。 */
const resetEmbedded = async (
  state: SessionState,
  runtimeStore: WritableStore<Promise<RuntimeResult>>,
  database: WorkerSqlDatabase | undefined,
  onTerminalInput: () => void,
  guard?: () => void,
  discardOtherTabs?: boolean,
) => {
  const { busy, commandFailed, recordSaver, draft, workspaceFiles } = state;
  if (!draft || !workspaceFiles || busy.getSnapshot()) return;
  busy.set(true);
  state.resetting = true;
  try {
    await runtimeStore.getSnapshot();
    const old = state.current;
    const withoutBoot =
      !old.runtime || state.startup.getSnapshot().kind === "idle" || state.bootFailed.getSnapshot();
    old.stopSaving();
    await clearSaved(state, database, old, guard, discardOtherTabs);
    commandFailed.set(false);
    resetViewState(state);
    state.bootFiles = state.project.files;
    workspaceFiles.discardPendingWrites({ reset: true });

    if (withoutBoot) {
      draft.replace(state.project.files);
      old.touched = false;
      old.cancelPendingWrites();
      recordSaver.clearFailedWrites();
      attachSaveWatch(state, old, draft.files);
      bumpSqlResets(state);
      return;
    }

    const nextInstance = createInstance(state, { touched: false, onTerminalInput });
    state.current = nextInstance;
    workspaceFiles.switchTo(forVisitor(state, nextInstance, draft.files));
    draft.replace(state.project.files);
    old.disposed = true;
    old.cancelPendingWrites();
    recordSaver.clearFailedWrites();
    attachSaveWatch(state, nextInstance, draft.files);
    state.workspace.set({
      files: workspaceFiles.files,
      editorFiles: workspaceFiles.editorFiles,
      log: nextInstance.log.log,
      terminal: nextInstance.log.terminal,
    });
    bumpSqlResets(state);
    await disposeWithTimeout(old.runtime, "実行環境を破棄できない");
    const next = bootEmbedded(state, nextInstance);
    runtimeStore.set(next);
    await next;
  } finally {
    state.resetting = false;
    busy.set(false);
  }
};

/** 作業ディレクトリのファイルを読んでから、実行環境を起動し直す。起動のコマンドは実行しない。 */
export const restartWithWorkdir = (
  state: SessionState,
  runtimeStore: WritableStore<Promise<RuntimeResult>>,
) =>
  state.embedded
    ? restartEmbedded(state, runtimeStore)
    : relaunch(state, runtimeStore, (old) => readWorkdir(state, old), false);

/** DB と保存したファイルを消し、初期ファイルに戻す。トップレベルでは起動のコマンドも実行し、枠では起動の前は起動せず、起動の後は実行待ちにする。 */
export const resetToInitial = (
  state: SessionState,
  runtimeStore: WritableStore<Promise<RuntimeResult>>,
  database: WorkerSqlDatabase | undefined,
  onTerminalInput: () => void = () => undefined,
  guard?: () => void,
  discardOtherTabs?: boolean,
) =>
  state.embedded
    ? resetEmbedded(state, runtimeStore, database, onTerminalInput, guard, discardOtherTabs)
    : relaunch(
        state,
        runtimeStore,
        () => toInitialState(state),
        true,
        (old) => clearSaved(state, database, old, guard, discardOtherTabs),
      );
