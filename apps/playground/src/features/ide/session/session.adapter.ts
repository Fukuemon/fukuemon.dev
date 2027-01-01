import {
  type BootOptions,
  type NodeRuntime,
  ReadLimitError,
  type Store,
} from "@fukuemon/node-runtime";
import { type RuntimeBridge, createRuntimeBridge } from "@fukuemon/runtime-bridge";
import { type WorkerSqlDatabase, createBrowserDatabase } from "@fukuemon/sql-runtime/worker";

import type { LoadFailed, ProjectLoad } from "../../../infrastructure/project/project";
import { type Sample, nodeHttpSample, storageScopeOf } from "../../../domain/samples/samples";
import {
  type Workspace,
  type WorkspaceLoad,
  createWorkspace,
  workspaceKey,
} from "../../../infrastructure/persistence/workspace";
import { projectName } from "../../../domain/project/labels";
import { materialIdOf } from "../../../domain/project/material-id";
import type { FetchFailure } from "./launch/fetch-failure.logic";
import { createDraftFiles } from "./save/draft-files.adapter";
import { SQL_PANE_QUERY } from "./messages.logic";
import {
  type NodeRecord,
  readSavedRecord,
} from "../../../infrastructure/persistence/node-record.logic";
import { saveManually } from "./save/manual-save.adapter";
import { createRecordSaver } from "./save/record-saver.adapter";
import { discardSaved, resetToInitial, restartWithWorkdir } from "./launch/relaunch.adapter";
import { type NodePendingReset, createNodePendingReset } from "./pending-reset.adapter";
import { consumeReloadMark, placeReloadMark, watchReloadMark } from "./launch/reload-mark.adapter";
import { checkUnkernelSupport, createUnkernelBoot } from "./launch/runtime-backend.adapter";
import {
  bootEmbedded,
  createInstance,
  markScreenTimedOut,
  launch,
  queueCommands,
} from "./launch/runtime-launch.adapter";
import { attachSaveWatch } from "./save/save-watch.adapter";
import { createSessionDatabase } from "./launch/session-database.adapter";
import type {
  Instance,
  NodeProject,
  ReloadNotice,
  RestartWarning,
  RuntimeResult,
  PreviousPort,
  ServerFailure,
  SessionState,
  Startup,
  SupportCheck,
  WorkspaceState,
} from "./session-state.logic";
import { forVisitor } from "./save/visitor-files.adapter";
import { createWorkspaceFiles } from "./save/workspace-files.adapter";
import { createStore, untilFalse } from "../../../shared/store/store";
import { resetFailureOf } from "../../../shared/sql/reset-failure.logic";
import { resetNeedsConfirm } from "../../../shared/store/pending-reset";
import { SAVE_READ, filesForRestart } from "../../../domain/project/save-rules.logic";
import { coalesce } from "../../../shared/lib/coalesce.logic";
import type { ManualSave, ManualSaveResult } from "../../../shared/lib/manual-save";

/** 確定の前に、DB の書き換えの判定を待つ上限（ms）。 */
const JUDGE_TIMEOUT_MS = 3_000;

/** Node の実行環境のページの、React の外の状態と操作。起動の Promise、保存、実行のボタン、起動し直す操作、初期の状態に戻す操作を持つ。 */
export type NodeSession = {
  project: NodeProject;
  /** 開いたサンプル。記事のプロジェクトでは無い。 */
  sample?: Sample;
  /** ヘッダに出すプロジェクトの名前。 */
  projectName: string;
  /** 実行環境のイメージを引く教材の ID。ライセンスのページの `material` に使う。 */
  materialId: string;
  /** 実行環境の起動の Promise。起動し直すと、新しい Promise に替わる。記事の枠では起動の前は `{ kind: "idle" }` で解決した Promise を持つ。 */
  runtime: Store<Promise<RuntimeResult>>;
  /** ペインが起動の Promise を待たずに読める、今の実行環境とファイル操作の状態。 */
  workspace: Store<WorkspaceState>;
  /** IndexedDB を読めず、ファイルを保存できないときは false である。 */
  canSave: boolean;
  /** 保存か手動の保存が失敗したときは true である。訪問者の変更の保存が通るか、訪問者の変更が全て保存済みだと分かるか、初期の状態に戻すと false に戻る。書き直しの失敗だけで立ったときは、書き直しが通っても false に戻る。 */
  saveFailed: Store<boolean>;
  /** 別のタブがレコードを替えたか消したために、保存を止めている間は true である。 */
  conflicted: Store<boolean>;
  /** 最後に確かめたときに、別のタブが保存したレコードがあったか。「初期の状態に戻す」の確認に文を足すために使う。 */
  otherTabSaved: Store<boolean>;
  /** 別のタブが保存したレコードがあるかを確かめ、otherTabSaved に入れて返す。 */
  checkOtherTab: () => Promise<boolean>;
  /** 知らせたときに見たレコードを、このタブの中身で置き換える。その後に別のタブが保存していれば、置き換えずにもう一度 conflicted にする。 */
  keepMine: () => Promise<void>;
  /** 保存を止めてページを読み込み直し、このタブの変更を捨てる。記事の枠では、枠だけが読み込み直される。 */
  loadOther: () => void;
  /** 最後に読んだ作業ディレクトリが、保存の上限を超えたときは true である。上限を下回って読めたときと、初期の状態に戻したときに false に戻る。 */
  overLimit: Store<boolean>;
  /** 訪問者の変更のうち、IndexedDB に保存できていないものがあるときは true である。保存できないページでは、変更の後は戻らない。 */
  savePending: Store<boolean>;
  /** 保存が通っていない変更があるパス。 */
  unsavedPaths: Store<ReadonlySet<string>>;
  /** 中身が保存されないファイルのパス。未保存の印を付けない。 */
  unsavablePaths: Store<ReadonlySet<string>>;
  /** このページで最後に保存が通った時刻。 */
  savedAt: Store<number | undefined>;
  /**
   * 待っている保存を今すぐ実行する。起動し直すか初期の状態に戻している間は、終わるのを待ってから保存する。
   * 押した時点で起動のコマンドを実行していたコードは、同じ実行環境のまま保存できたら実行し直す。
   * 保存の途中に重ねて呼んだときは、今の保存の後にもう 1 回だけ保存し、呼んだ全部が最後の保存の結末を受け取る。
   */
  save: () => Promise<ManualSave>;
  /** save と同じく待っている保存を実行し、コードは実行し直さない。確定待ちは確定しないので、呼ぶ前に終わらせる。 */
  saveForSwitch: () => Promise<ManualSaveResult>;
  /** 最後に起動し直したときの案内。作業ディレクトリを読めず、最後に読めたファイルか前に起動したときのファイルで起動したときは read-failed、読めたが待っていた書き込みが上限までに終わらなかったときは write-unfinished、案内が無いときは undefined である。作業ディレクトリを読む起動し直しを始めるとき、記事の枠の起動し直し、初期の状態に戻したときに undefined に戻る。 */
  restartWarning: Store<RestartWarning | undefined>;
  /** 実行環境を起動できなかったときは true である。起動し直しと初期の状態に戻す操作で新しい起動を始めると、false に戻る。 */
  bootFailed: Store<boolean>;
  /** IndexedDB に保存したファイルがあるか。 */
  hasSaved: Store<boolean>;
  /** 保存したファイルの初期ファイルのバージョンが、プロジェクトのものと違うか。記事から開いていないページ（デフォルトのプロジェクトとサンプル）では、いつも false である。 */
  versionChanged: Store<boolean>;
  /** 起動のコマンドを起動できなかったときは true である。次に実行を始めたときと、起動し直したときに false に戻る。自動の実行と、実行のボタンの両方で立つ。 */
  commandFailed: Store<boolean>;
  /** 今の実行の起動のコマンドで、プレビューに画面が出たか。 */
  screenShown: Store<boolean>;
  /** 今の実行のサーバーの起動の失敗。 */
  serverFailure: Store<ServerFailure | undefined>;
  /** 画面を待つ上限が過ぎて、前からあるサーバーの画面に戻すために、段階の表示を外しているか。 */
  uncovered: Store<boolean>;
  /** 起動のコマンドのポートの時間切れで画面を戻すときに出すポート。 */
  restoredPort: Store<number | undefined>;
  /** 今の実行の起動のコマンドのどれかが、待ち受けたか。 */
  commandListening: Store<boolean>;
  /** 今の実行の起動のコマンドの画面と数えないポート。 */
  previousPorts: Store<ReadonlyMap<number, PreviousPort>>;
  /** port の画面の読み込みが成功したことを知らせる。 */
  markScreenShown: (port: number) => void;
  /** port の画面の読み込みが、上限までに終わらなかったことを知らせる。 */
  markScreenTimedOut: (port: number) => void;
  /** 起動のコマンドが失敗で終わった回数。0 でない終了コードか、待ち受ける前か画面が出る前の終了である。 */
  startFailures: Store<number>;
  /** 出ているエラーの件数を消す操作の回数。「実行」、起動し直し、初期の状態に戻すを押した時点で増える。確認のダイアログを出すときは、確認で進めると決めた時点で増える。 */
  errorClears: Store<number>;
  /**
   * 実行か、実行環境の起動し直しを始めた回数。「実行」、保存の後の自動の実行し直し（保存を待つ間に「実行」を呼んだときを除く）、起動し直し、初期の状態に戻す操作で、始めたその場で増える。
   * 押したその実行だけに関わる知らせを、次の実行が始まったときに終えるために使う。busy の間に呼んだ起動し直しと初期の状態に戻す操作は数えない。「実行」は busy の間に呼んでも数える。
   */
  launches: Store<number>;
  /** 起動し直しか初期の状態に戻す操作を始めてから、実行環境が替わるまで true である。この間の前の実行環境のエラーは数えない。 */
  replacing: Store<boolean>;
  /**
   * 開く前にタブが落とされて読み込み直されたときの知らせ。restored は保存したファイルが残っていたとき、missing は残っていなかったか読めなかったときである。
   * 読み込み直していないときと、「実行」か「実行環境を再起動」を押した後は undefined である（apps/playground/adr/memory-reload-notice.md）。
   */
  reloadNotice: Store<ReloadNotice | undefined>;
  /** 起動し直すか、初期の状態に戻している間は true である。 */
  busy: Store<boolean>;
  /** 起動し直しか初期の状態に戻す操作に成功した回数。busy の間に呼んで何もしなかった分は数えない。 */
  recoveries: Store<number>;
  /** 今の実行環境の起動の進み。実行のボタンは、起動に失敗していなければ、idle、waiting-run、started のときに押せる。訪問者がログで打った npm install は、この値を変えない。 */
  startup: Store<Startup>;
  /** DB を使うプロジェクトのときだけある、ページの PGlite。起動し直しても同じものを使い、初期の状態に戻すと中身を作り直す。 */
  database?: WorkerSqlDatabase;
  /**
   * SQL のペインか Node のコードが DB を変えたか。取り消されずに確定したときに true に、初期の状態に戻すと false になる。起動し直しでは変えない。
   * DB を使わないプロジェクトでは、いつも false である。
   */
  databaseWritten: Store<boolean>;
  /** SQL のペインか Node のコードが、トランザクションを開いたままにしているか。DB を使わないプロジェクトでは、いつも false である。 */
  inTransaction: Store<boolean>;
  /** SQL のペインの入力欄の SQL。起動し直すときは残し、初期の状態に戻すと最初の SQL に戻る。 */
  sqlQuery: Store<string>;
  /** SQL のペインの入力欄の SQL を替える。訪問者の操作とみなして保存を予約する。レコードに SQL を入れるのは、DB を使うプロジェクトだけである。 */
  setSqlQuery: (sql: string) => void;
  /** 初期の状態に戻した回数。SQL のペインは、増えたときに入力欄の元に戻す履歴を消す。記事の枠のエディタは、増えたときに作り直す。 */
  sqlResets: Store<number>;
  /** 記事の枠でまだ起動していない実行環境の起動を始める。何度呼んでも起動は 1 回だけ始め、失敗した後は起動しない。 */
  start: () => Promise<RuntimeResult>;
  /** npm install の後に、起動のコマンドを実行する。前に実行した起動のコマンドが動いていれば、止めてから実行する。自動の npm install が失敗したときは、実行しない。起動の途中に呼んだときは、起動を待ってから実行する。確定待ちの間に呼んだときは確定し、onSettled で実行が始まるか（確定できたか）を 1 回知らせる。 */
  run: (onSettled?: (started: boolean) => void) => Promise<void>;
  /** 作業ディレクトリのファイルを読んでから、実行環境を起動し直す。起動のコマンドは実行しない。 */
  restart: () => Promise<void>;
  /** 保存したファイルを消し、初期ファイルに戻す。別のタブが保存したレコードがあるときは、discardOtherTabs でなければ何も消さず resetNeedsConfirm で失敗する。トップレベルでは初めて開いたときと同じく起動し直して起動のコマンドも実行する。記事の枠では、起動の前と起動に失敗した後は起動せずに表だけを戻し、起動の後は起動のコマンドを実行せず実行待ちにする。消せないときは失敗し、起動し直さない。 */
  reset: (options?: { discardOtherTabs?: boolean }) => Promise<void>;
  /** 確認を出さない「初期の状態に戻す」の確定待ち。save、run、restart、setSqlQuery は、確定待ちの間は確定してから働く。 */
  pendingReset: NodePendingReset;
  /** シェルでパッケージを取得できずに失敗した回数。0 より大きい間は知らせを出し、「実行」、「実行環境を再起動」、「初期の状態に戻す」で 0 に戻す。 */
  terminalFetchFailures: Store<number>;
  /** 最後に数えた失敗の種類。知らせの文を選ぶ。 */
  terminalFetchFailureKind: Store<FetchFailure | undefined>;
};

/** createNodeSession に渡す、開いたプロジェクト、保存先、読んだレコードと、テストで差し替える依存。 */
export type NodeSessionOptions = {
  project: NodeProject;
  saved: WorkspaceLoad<unknown>;
  storage: Workspace<NodeRecord>;
  /** 記事の埋め込みの枠か。真のときは、作った時点で起動せず、起動の前と途中の編集を表で受け付ける。 */
  embedded?: boolean;
  /** 記事の埋め込みの ID。サンプル（記事から開いていないページ）では無い。 */
  embedId?: string | undefined;
  /** 記事から開いていないページのサンプル。ヘッダの名前に使う。 */
  sample?: Sample;
  /** 開く前に、タブが落とされて読み込み直されたか。iOS と iPadOS の外では false である。 */
  reloaded?: boolean;
  /** 実行環境を起動する関数。省くと unkernel で起動する。 */
  boot?: (options: BootOptions) => Promise<NodeRuntime>;
  /** 記事の枠を開いたときに、対応の判定だけを呼ぶ関数。boot を省いたときは unkernel の判定を使う。 */
  checkSupport?: SupportCheck;
  /** 起動を始めるときに 1 度だけ呼ぶ処理。iOS と iPadOS の読み込み直しの印を置くために使う。 */
  onBootStart?: () => void;
  /** 起動途中の差を 1 回書き込むときの上限時間（ms）。テストから差し替える。 */
  writeTimeoutMs?: number;
  /** true のときは、起動の段階を画面に出す。省くと、boot を省いたときだけ true である。 */
  reportsBoot?: boolean;
  createDatabase?: (options: { initialSql?: string; storageName?: string }) => WorkerSqlDatabase;
  bridge?: RuntimeBridge;
  now?: () => number;
  /** ページを読み込み直す関数。テストから差し替える。 */
  reload?: () => void;
};

/**
 * Node のプロジェクトの実行環境、保存、画面の状態をまとめた NodeSession を作る。記事の枠では作った時点で起動せず、start、run、restart の呼び出しか端末の入力で起動する。それ以外では作った時点で起動する。
 *
 * @param options - プロジェクト、読んだレコードと保存先、埋め込みの指定、差し替える依存
 * @returns 画面が購読する Store と、実行、再起動、保存、初期化の操作
 */
export function createNodeSession({
  project,
  saved,
  storage,
  embedded = false,
  embedId,
  sample,
  reloaded = false,
  boot: givenBoot,
  checkSupport: givenCheckSupport,
  onBootStart,
  writeTimeoutMs,
  reportsBoot = givenBoot === undefined,
  createDatabase = createBrowserDatabase,
  bridge = createRuntimeBridge(),
  now = Date.now,
  reload = () => globalThis.location.reload(),
}: NodeSessionOptions): NodeSession {
  const database = createSessionDatabase({ project, embedId, createDatabase, bridge });
  const { record, needsRewrite } = readSavedRecord(saved);
  const canSave = saved.kind !== "unavailable";
  // constraint: 本文は開いたときに読んだレコードで決める。hasSaved は保存のたびに変わるので使わない
  const reloadNotice = createStore<ReloadNotice | undefined>(
    reloaded ? (record !== undefined ? "restored" : "missing") : undefined,
  );
  const sqlQuery = createStore(record?.sql ?? SQL_PANE_QUERY);
  const materialId = materialIdOf(embedId ?? sample?.id ?? nodeHttpSample.id);
  const boot = givenBoot ?? createUnkernelBoot(materialId);
  const checkSupport =
    givenCheckSupport ??
    (embedded && givenBoot === undefined ? () => checkUnkernelSupport(materialId) : undefined);
  const recordSaver = createRecordSaver({
    storage,
    record,
    needsRewrite,
    canSave,
    projectVersion: project.version,
    now,
    ...(project.database === true && { sql: sqlQuery.getSnapshot }),
  });
  let bootMarked = false;
  const markBootStart = onBootStart
    ? () => {
        if (bootMarked) return;
        bootMarked = true;
        onBootStart();
      }
    : undefined;
  let current: Instance;
  const initialFiles = record?.files ?? project.files;
  const workspace = createStore<WorkspaceState>({
    log: createStore([]),
    terminal: {
      output: { read: () => "", subscribe: () => () => undefined },
      write: () => undefined,
      resize: () => undefined,
    },
  });
  const replacing = createStore(false);
  const state: SessionState = {
    project,
    embedded,
    bridge,
    boot,
    reportsBoot,
    recordSaver,
    startup: createStore<Startup>(
      embedded ? { kind: "idle" } : { kind: "installing", autoStart: record === undefined },
    ),
    commandFailed: createStore(false),
    screenShown: createStore(false),
    serverFailure: createStore<ServerFailure | undefined>(undefined),
    uncovered: createStore(false),
    restoredPort: createStore<number | undefined>(undefined),
    commandListening: createStore(false),
    previousPorts: createStore<ReadonlyMap<number, PreviousPort>>(new Map()),
    startFailures: createStore(0),
    bootFailed: createStore(false),
    terminalFetchFailures: createStore(0),
    terminalFetchFailureKind: createStore<FetchFailure | undefined>(undefined),
    restartWarning: createStore<RestartWarning | undefined>(undefined),
    versionChanged: createStore(
      record !== undefined && embedId !== undefined && record.version !== project.version,
    ),
    busy: createStore(false),
    sqlQuery,
    sqlResets: createStore(0),
    workspace,
    ...(markBootStart && { onBootStart: markBootStart }),
    ...(writeTimeoutMs !== undefined && { writeTimeoutMs }),
    get current() {
      return current;
    },
    set current(next) {
      current = next;
      replacing.set(false);
    },
    bootFiles: initialFiles,
    lastRead: undefined,
    visitorActed: false,
    sqlChangedWhileRelaunching: false,
    resetting: false,
  };
  const { busy } = state;
  const recoveries = createStore(0);
  const countRecovery = () => recoveries.set(recoveries.getSnapshot() + 1);
  const errorClears = createStore(0);
  const clearErrors = () => errorClears.set(errorClears.getSnapshot() + 1);
  const launches = createStore(0);
  const countLaunch = () => launches.set(launches.getSnapshot() + 1);
  let runCalls = 0;

  let runRequested = false;
  const startBoot = ({
    autoStart = false,
  }: { autoStart?: boolean } = {}): Promise<RuntimeResult> => {
    if (!embedded) return runtimeStore.getSnapshot();
    if (busy.getSnapshot()) return runtimeStore.getSnapshot();
    if (autoStart) {
      runRequested = true;
      const currentStartup = state.startup.getSnapshot();
      if (currentStartup.kind === "installing" && !currentStartup.autoStart) {
        state.startup.set({ ...currentStartup, autoStart: true });
      }
    }
    if (state.startup.getSnapshot().kind !== "idle" || state.bootFailed.getSnapshot()) {
      return runtimeStore.getSnapshot();
    }
    const next = bootEmbedded(state, state.current, { displayAutoStart: () => runRequested });
    runtimeStore.set(next);
    return next;
  };
  const onTerminalInput = () => {
    if (
      embedded &&
      state.startup.getSnapshot().kind === "idle" &&
      !state.bootFailed.getSnapshot()
    ) {
      void startBoot();
    }
  };

  let runtimeStore: ReturnType<typeof createStore<Promise<RuntimeResult>>>;
  if (embedded) {
    const draft = createDraftFiles(initialFiles, (files) => {
      state.bootFiles = files;
    });
    const idleInstance = createInstance(state, {
      touched: record !== undefined,
      onTerminalInput,
    });
    current = idleInstance;
    const workspaceFiles = createWorkspaceFiles(forVisitor(state, idleInstance, draft.files));
    state.draft = draft;
    state.workspaceFiles = workspaceFiles;
    attachSaveWatch(state, idleInstance, draft.files);
    workspace.set({
      files: workspaceFiles.files,
      editorFiles: workspaceFiles.editorFiles,
      log: idleInstance.log.log,
      terminal: idleInstance.log.terminal,
    });
    runtimeStore = createStore<Promise<RuntimeResult>>(Promise.resolve({ kind: "idle" }));

    if (checkSupport) {
      void checkSupport()
        .then((support) => {
          if (support.supported) return;
          if (state.current !== idleInstance || state.startup.getSnapshot().kind !== "idle") return;
          state.bootFailed.set(true);
          runtimeStore.set(Promise.resolve({ kind: "unavailable", reason: support.reason }));
          workspace.set({
            files: workspaceFiles.files,
            editorFiles: workspaceFiles.editorFiles,
            log: idleInstance.log.log,
            terminal: idleInstance.log.terminal,
            reason: support.reason,
          });
        })
        .catch((error: unknown) => {
          console.error("実行環境の対応を確かめられない", error);
        });
    }
  } else {
    /** 保存したファイルがあるとき（再訪）は、起動のコマンドを、訪問者が実行のボタンを押してから実行する (apps/playground/adr/node-runtime-boot.md)。 */
    runtimeStore = createStore(
      launch(state, state.bootFiles, {
        autoStart: record === undefined,
        touched: record !== undefined,
      }),
    );
  }

  const setSqlQuery = (sql: string) => {
    if (sql === sqlQuery.getSnapshot()) return;
    sqlQuery.set(sql);
    current.touched = true;
    state.visitorActed = true;
    recordSaver.noteChange();
    if (busy.getSnapshot()) state.sqlChangedWhileRelaunching = true;
    current.requestSave();
  };
  /** 実行環境を替える操作を実行する。busy の間の操作は何もしないので、replacing を変えない。 */
  const replaceRuntime = async (operate: () => Promise<void>) => {
    if (busy.getSnapshot()) return operate();
    replacing.set(true);
    try {
      await operate();
    } finally {
      replacing.set(false);
    }
  };
  const otherTabSaved = createStore(false);
  const checkOtherTab = async () => {
    const changed = await recordSaver.changedElsewhere();
    otherTabSaved.set(changed);
    return changed;
  };
  const resetWith = async (guard?: () => void, discardOtherTabs?: boolean) => {
    runRequested = false;
    state.terminalFetchFailures.set(0);
    const ignored = busy.getSnapshot();
    const old = state.current;
    if (!ignored) old.restarting = true;
    await replaceRuntime(() =>
      resetToInitial(state, runtimeStore, database, onTerminalInput, guard, discardOtherTabs),
    )
      .catch(async (error: unknown) => {
        if (error === resetNeedsConfirm) await checkOtherTab();
        throw error;
      })
      .finally(() => {
        // constraint: 戻せずに前の実行環境が残ると、そのシェルを使い続ける。無視した呼び出しでは、進行中の操作の印を外さない
        if (!ignored) old.restarting = false;
      });
    if (!ignored) {
      otherTabSaved.set(false);
      countRecovery();
    }
  };
  const reset = ({ discardOtherTabs }: { discardOtherTabs?: boolean } = {}) => {
    if (!busy.getSnapshot()) {
      countLaunch();
      clearErrors();
    }
    return resetWith(undefined, discardOtherTabs);
  };
  const isDirty = () =>
    database !== undefined &&
    (database.unjudged() ||
      database.databaseWritten.getSnapshot() ||
      database.inTransaction.getSnapshot());
  const assertClean = () => {
    if (isDirty()) throw resetNeedsConfirm;
  };
  /** 起動できなかったときに、確定待ちの間の書き換えを、次に起動するファイルとして保存する。 */
  const keepDraft = async (draft: NodeRuntime["files"]) => {
    current.touched = true;
    state.visitorActed = true;
    const readAt = recordSaver.changeCount();
    try {
      const entries = await draft.readAll(SAVE_READ);
      state.bootFiles = filesForRestart(entries);
      state.lastRead = state.bootFiles;
      recordSaver.persist({ kind: "read", entries }, readAt);
    } catch (error) {
      if (!(error instanceof ReadLimitError)) throw error;
      recordSaver.persist({ kind: "over-limit" }, readAt);
    }
  };
  /** 確定待ちの確定を待っている起動し直しの数。 */
  let restartWaiting = 0;
  const pendingReset = createNodePendingReset({
    initialFiles: project.files,
    isDirty,
    judge: () =>
      database?.unjudged() &&
      !database.databaseWritten.getSnapshot() &&
      !database.inTransaction.getSnapshot()
        ? database.judge(JUDGE_TIMEOUT_MS)
        : undefined,
    reset: () =>
      resetWith(() => {
        assertClean();
        // constraint: 単独のページの起動し直しは確定の起動し直しで終わるので、最後の確認を通った後、その起動の前に件数を消す
        if (!embedded && restartWaiting > 0) clearErrors();
      }),
    discard: () => discardSaved(state, database, assertClean),
    failureOf: () => resetFailureOf(database?.status),
    keepDraft,
    currentRuntime: () => runtimeStore.getSnapshot(),
    currentFiles: async () => {
      if (embedded) return workspace.getSnapshot().editorFiles;
      const result = await runtimeStore.getSnapshot();
      return result.kind === "running" ? (result.editorFiles ?? result.runtime.files) : undefined;
    },
    applySql: setSqlQuery,
  });
  // constraint: 確定待ちは「初期の状態に戻す」を押して始まる。取り消しても件数と取得の失敗の数は戻さない
  pendingReset.state.subscribe(() => {
    if (pendingReset.state.getSnapshot() !== "pending") return;
    countLaunch();
    clearErrors();
    state.terminalFetchFailures.set(0);
  });
  /** 確定待ちを確定する。起動のコマンドと起動し直しを、確定の起動し直しに任せるときは "done" を返す。 */
  const settlePending = async (): Promise<"proceed" | "done" | "dropped"> => {
    if (pendingReset.state.getSnapshot() === "none") return "proceed";
    if (!(await pendingReset.commit())) return "dropped";
    // constraint: 単独のページは、確定の起動し直しが起動のコマンドも実行する
    return embedded ? "proceed" : "done";
  };

  const save = coalesce<SavePress, ManualSaveResult, ManualSave>(
    async () => {
      for (;;) {
        await untilFalse(busy);
        // constraint: 単独のページの起動の途中は、読むファイルがまだ無いので、起動を待ってから保存する
        if (!embedded && !current.runtime) await runtimeStore.getSnapshot();
        const instance = current;
        const result = await saveManually(state, canSave);
        // constraint: 起動し直しと重なった保存は、監視が止まって読み込みが捨てられるので、終わってからやり直す
        if (!busy.getSnapshot() && current === instance) return result;
      }
    },
    (result, press) => {
      if (result === "failed") recordSaver.markFailed();
      const instance = current;
      const runtime = instance.runtime;
      const reruns =
        result === "saved" &&
        press.ran &&
        press.instance === instance &&
        runtime !== undefined &&
        !busy.getSnapshot() &&
        state.startup.getSnapshot().kind === "started";
      // constraint: 起動のコマンドの失敗は commandFailed で画面に出る
      if (reruns) {
        // constraint: 保存を待つ間に呼んだ「実行」の知らせを、この再実行で終えない
        if (press.runs === runCalls) countLaunch();
        void queueCommands(state, instance, runtime).catch(() => undefined);
      }
      return { result, reruns };
    },
    // constraint: 重なった保存のどれかが再実行を求めたら、後の保存が求めなくても再実行する
    (previous, next) => ({
      instance: next.instance,
      runs: previous.runs,
      ran: next.ran || (previous.ran && previous.instance === next.instance),
    }),
  );

  return {
    project,
    runtime: runtimeStore,
    workspace,
    ...(database && { database }),
    databaseWritten: database?.databaseWritten ?? createStore(false),
    inTransaction: database?.inTransaction ?? createStore(false),
    canSave,
    saveFailed: recordSaver.saveFailed,
    conflicted: recordSaver.conflicted,
    otherTabSaved,
    checkOtherTab,
    keepMine: async () => {
      recordSaver.keep();
      // constraint: 起動し直しと重なると書かれないので、手動の保存と同じ列で書く
      await save({ instance: current, ran: false, runs: runCalls });
    },
    loadOther: () => {
      current.stopSaving();
      reload();
    },
    overLimit: recordSaver.overLimit,
    savePending: recordSaver.savePending,
    unsavedPaths: recordSaver.unsavedPaths,
    unsavablePaths: recordSaver.unsavablePaths,
    savedAt: recordSaver.savedAt,
    save: async () => {
      if (pendingReset.state.getSnapshot() !== "none" && !(await pendingReset.commit())) {
        return { result: "failed", reruns: false };
      }
      return save({
        instance: current,
        ran: !busy.getSnapshot() && state.startup.getSnapshot().kind === "started",
        runs: runCalls,
      });
    },
    saveForSwitch: async () =>
      (await save({ instance: current, ran: false, runs: runCalls })).result,
    restartWarning: state.restartWarning,
    bootFailed: state.bootFailed,
    ...(sample && { sample }),
    materialId,
    projectName: projectName({
      ...(embedId !== undefined && { embedId }),
      ...(sample && { sample }),
    }),
    hasSaved: recordSaver.hasSaved,
    versionChanged: state.versionChanged,
    reloadNotice,
    busy,
    recoveries,
    startup: state.startup,
    commandFailed: state.commandFailed,
    screenShown: state.screenShown,
    uncovered: state.uncovered,
    restoredPort: state.restoredPort,
    commandListening: state.commandListening,
    previousPorts: state.previousPorts,
    markScreenShown: (port) => markScreenShown(state, port),
    markScreenTimedOut: (port) => markScreenTimedOut(state, port),
    serverFailure: state.serverFailure,
    startFailures: state.startFailures,
    errorClears,
    launches,
    replacing,
    sqlQuery,
    sqlResets: state.sqlResets,
    setSqlQuery: (sql) => {
      if (pendingReset.state.getSnapshot() === "none") setSqlQuery(sql);
      else pendingReset.setSqlQuery(sql);
    },
    start: () => startBoot(),
    run: async (onSettled) => {
      runCalls += 1;
      countLaunch();
      clearErrors();
      if (pendingReset.state.getSnapshot() !== "none") {
        const settled = await settlePending();
        onSettled?.(settled !== "dropped");
        if (settled !== "proceed") return;
      }
      if (embedded && busy.getSnapshot()) return;
      reloadNotice.set(undefined);
      state.terminalFetchFailures.set(0);
      if (embedded) {
        await startBoot({ autoStart: true });
      } else {
        await runtimeStore.getSnapshot();
      }
      const instance = current;
      const runtime = instance.runtime;
      if (!runtime || busy.getSnapshot()) return;
      instance.touched = true;
      state.visitorActed = true;
      // constraint: 自動の npm install が失敗したときは、起動のコマンドを実行しない (apps/playground/adr/node-runtime-boot.md)
      if ((await instance.install) !== 0) return;
      await queueCommands(state, instance, runtime);
    },
    restart: async () => {
      if (!busy.getSnapshot()) countLaunch();
      if (pendingReset.state.getSnapshot() !== "none") {
        restartWaiting += 1;
        const settled = await settlePending().finally(() => (restartWaiting -= 1));
        if (settled !== "proceed") return;
      }
      runRequested = false;
      reloadNotice.set(undefined);
      state.terminalFetchFailures.set(0);
      const ignored = busy.getSnapshot();
      const old = state.current;
      if (!ignored) {
        clearErrors();
        old.restarting = true;
      }
      await replaceRuntime(() => restartWithWorkdir(state, runtimeStore)).finally(() => {
        // constraint: 起動し直せずに前の実行環境が残ると、そのシェルを使い続ける。無視した呼び出しでは、進行中の起動し直しの印を外さない
        if (!ignored) old.restarting = false;
      });
      // constraint: 起動の失敗は reject せず unavailable で返る
      if (!ignored && (await runtimeStore.getSnapshot()).kind === "running") countRecovery();
    },
    reset,
    pendingReset,
    terminalFetchFailures: state.terminalFetchFailures,
    terminalFetchFailureKind: state.terminalFetchFailureKind,
  };
}

/**
 * port の画面の読み込みが成功したことを受ける。今の実行の画面と数えるのは、今の一覧にあり、前の実行の印が無いポートである。
 * 前からあるサーバーは、失敗の表示を出している間は画面と数え、起動のコマンドが待ち受けないまま上限を過ぎた後は、段階の表示を外すだけにする。
 */
const markScreenShown = (state: SessionState, port: number) => {
  const instance = state.current;
  if (!instance.runtime?.ports.getSnapshot().some((open) => open.port === port)) return;
  instance.loadedPorts.add(port);
  const mark = state.previousPorts.getSnapshot().get(port);
  const failed = state.serverFailure.getSnapshot() !== undefined;
  if (mark === undefined || (mark === "before" && failed)) {
    state.screenShown.set(true);
    return;
  }
  if (mark !== "before" || !instance.overdue) return;
  if (!instance.commands.some((handle) => handle.hasListened())) state.uncovered.set(true);
};

/** 手動の保存を押した時点の実行環境と、その実行環境で起動のコマンドを実行していたか、それまでに「実行」を呼んだ回数。 */
type SavePress = { instance: Instance; ran: boolean; runs: number };

/** createNodeSessionOpener が返す関数の結果。開けなかったときは LoadFailed になる。 */
export type NodeSessionLoad = { kind: "opened"; session: NodeSession } | LoadFailed;

/**
 * ページの URL のクエリから、プロジェクトと保存したファイルを読み、NodeSession を返す。埋め込みの ID ごとに 1 つの NodeSession を作る。
 * React の use に渡すので、同じ埋め込みの ID には、同じ Promise を返す。プロジェクトを開けないときは、読み込みの failed をそのまま返す。
 */
export function createNodeSessionOpener(
  loadProject: (search: string) => Promise<ProjectLoad<"node">>,
  openWorkspace: (scope: string | undefined) => Workspace<NodeRecord> = (scope) =>
    createWorkspace("node", scope),
  create: (options: NodeSessionOptions) => NodeSession = createNodeSession,
  detectReload?: (workspaceKey: string) => boolean,
  options: { embedded?: boolean; placeReload?: (workspaceKey: string) => void } = {},
) {
  const embedded = options.embedded === true;
  const detect = detectReload ?? (embedded ? consumeReloadMark : watchReloadMark);
  const place = options.placeReload ?? placeReloadMark;
  const opened = new WeakMap<Promise<ProjectLoad<"node">>, Promise<NodeSessionLoad>>();
  const reloadedByKey = new Map<string, boolean>();
  // constraint: 形に合わない埋め込みの ID と知らない `sample` ではプロジェクトを開けないので、IndexedDB を読まない
  const readSaved = (search: string) => {
    const target = storageScopeOf(search);
    if (target === undefined) return undefined;
    const storage = openWorkspace(target.scope);
    // constraint: 印は保存のキーごとに 1 度だけ読む。2 度目は、このページが置いた印を読んでしまう
    const key = workspaceKey("node", target.scope);
    const reloaded = reloadedByKey.get(key) ?? detect(key);
    reloadedByKey.set(key, reloaded);
    return { key, storage, saved: storage.load(), reloaded };
  };
  const open = async (
    load: Promise<ProjectLoad<"node">>,
    early: ReturnType<typeof readSaved>,
  ): Promise<NodeSessionLoad> => {
    const result = await load;
    if (result.kind === "failed") return result;
    if (!early) return { kind: "failed", embedId: result.embedId ?? "", reason: "not-found" };
    return {
      kind: "opened",
      session: create({
        project: result.project,
        saved: await early.saved,
        storage: early.storage,
        ...(embedded && { embedded: true, onBootStart: () => place(early.key) }),
        embedId: result.embedId,
        ...(result.sample && { sample: result.sample }),
        reloaded: early.reloaded,
      }),
    };
  };
  return (search: string): Promise<NodeSessionLoad> => {
    const load = loadProject(search);
    const session = opened.get(load) ?? open(load, readSaved(search));
    opened.set(load, session);
    return session;
  };
}
