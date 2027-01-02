/** テストで使う偽物。全部のメンバーを既定値で埋め、テストが見るメンバーだけを差し替える。 */
import type { NodeRuntime } from "@fukuemon/node-runtime";
import type { SqlDatabase } from "@fukuemon/sql-runtime";
import type { WorkerSqlDatabase } from "@fukuemon/sql-runtime/worker";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { createStore } from "../../../shared/store/store";
import { createNodePendingReset } from "./pending-reset.adapter";
import type { FetchFailure } from "./launch/fetch-failure.logic";
import { createLogTerminal, type ShellTerminal } from "./launch/log-terminal.adapter";
import type { NodeSession } from "./session.adapter";
import type {
  Instance,
  PreviousPort,
  ServerFailure,
  SessionState,
  Startup,
  WorkspaceState,
  RestartWarning,
} from "./session-state.logic";

const pending = <T>() => new Promise<T>(() => {});
const noop = () => {};
const done = async () => {};
const unsubscribe = () => noop;

/**
 * ファイルが 1 つも無く、書き込みと削除が何もせず成功する、偽物のファイル操作を作る。
 *
 * @param overrides - 差し替えるメンバー
 * @returns 既定値に overrides を重ねたファイル操作
 */
export const fakeRuntimeFiles = (
  overrides: Partial<NodeRuntime["files"]> = {},
): NodeRuntime["files"] => ({
  tree: createStore([]),
  changes: { subscribe: unsubscribe },
  exists: async () => false,
  read: async () => "",
  readAll: async () => [],
  write: done,
  createDirectory: done,
  rename: done,
  remove: done,
  ...overrides,
});

/**
 * 偽物の実行環境を作る。プロセスの起動は解決せず、待ち受けるポートと記録は無い。
 *
 * @param overrides - 差し替えるメンバー
 * @returns 既定値に overrides を重ねた実行環境
 */
export const fakeRuntime = (overrides: Partial<NodeRuntime> = {}): NodeRuntime => ({
  files: fakeRuntimeFiles(),
  processes: { list: createStore([]), get: () => undefined, start: pending, startShell: pending },
  ports: Object.assign(createStore([]), { attachPreview: unsubscribe }),
  httpExchanges: createStore([]),
  consoleEntries: createStore([]),
  consoleErrors: createStore(0),
  startScript: pending,
  dispose: done,
  ...overrides,
});

/**
 * 出力が無く、入力と大きさの変更を捨てる、偽物のシェルの端末を作る。
 *
 * @param overrides - 差し替えるメンバー
 * @returns 既定値に overrides を重ねた端末
 */
export const fakeShellTerminal = (overrides: Partial<ShellTerminal> = {}): ShellTerminal => ({
  output: { read: () => "", subscribe: unsubscribe },
  write: noop,
  resize: noop,
  ...overrides,
});

/**
 * 使える状態で、実行すると結果が空になる、偽物の DB を作る。
 *
 * @param overrides - 差し替えるメンバー
 * @returns 既定値に overrides を重ねた DB
 */
const fakeSqlDatabase = (overrides: Partial<SqlDatabase> = {}): SqlDatabase => ({
  status: createStore({ kind: "ready" }),
  run: async () => ({ results: [], ms: 0 }),
  ...overrides,
});

/**
 * fakeSqlDatabase に、読み込みと消去が何もせず成功する Worker の操作を足した DB を作る。
 *
 * @param overrides - 差し替えるメンバー
 * @returns 既定値に overrides を重ねた DB
 */
export const fakeWorkerSqlDatabase = (
  overrides: Partial<WorkerSqlDatabase> = {},
): WorkerSqlDatabase => ({
  ...fakeSqlDatabase(),
  phase: createStore({ kind: "idle" }),
  load: done,
  clear: done,
  exchange: async () => ({ message: new Uint8Array() }),
  close: noop,
  claim: async () => undefined,
  claimed: () => true,
  takeOver: async () => true,
  onClaim: () => undefined,
  probe: async () => undefined,
  ...overrides,
});

/**
 * 起動済みの扱いで、保存できて、実行環境の Promise が解決しない、偽物の NodeSession を作る。
 *
 * @param overrides - 差し替えるメンバー
 * @returns 既定値に overrides を重ねたセッション
 */
export const fakeNodeSession = (overrides: Partial<NodeSession> = {}): NodeSession => ({
  pendingReset: createNodePendingReset({
    initialFiles: nodeDefaultProject.files,
    isDirty: () => false,
    reset: overrides.reset ?? done,
    discard: done,
    currentFiles: async () => undefined,
    applySql: noop,
  }),
  databaseWritten: createStore(false),
  inTransaction: createStore(false),
  project: nodeDefaultProject,
  projectName: "todo-app",
  materialId: "node-http",
  runtime: createStore(pending()),
  workspace: createStore<WorkspaceState>({ log: createStore([]), terminal: fakeShellTerminal() }),
  canSave: true,
  saveFailed: createStore(false),
  conflicted: createStore(false),
  otherTabSaved: createStore(false),
  checkOtherTab: async () => false,
  keepMine: done,
  loadOther: noop,
  overLimit: createStore(false),
  savePending: createStore(false),
  unsavedPaths: createStore<ReadonlySet<string>>(new Set()),
  unsavablePaths: createStore<ReadonlySet<string>>(new Set()),
  savedAt: createStore(undefined),
  save: async () => ({ result: "saved", reruns: false }),
  saveForSwitch: async () => "saved",
  restartWarning: createStore<RestartWarning | undefined>(undefined),
  bootFailed: createStore(false),
  hasSaved: createStore(false),
  versionChanged: createStore(false),
  commandFailed: createStore(false),
  screenShown: createStore(false),
  serverFailure: createStore<ServerFailure | undefined>(undefined),
  uncovered: createStore(false),
  restoredPort: createStore<number | undefined>(undefined),
  commandListening: createStore(false),
  previousPorts: createStore<ReadonlyMap<number, PreviousPort>>(new Map()),
  markScreenShown: noop,
  markScreenTimedOut: noop,
  startFailures: createStore(0),
  errorClears: createStore(0),
  launches: createStore(0),
  replacing: createStore(false),
  reloadNotice: createStore(undefined),
  busy: createStore(false),
  recoveries: createStore(0),
  startup: createStore<Startup>({ kind: "started" }),
  sqlQuery: createStore(""),
  setSqlQuery: noop,
  sqlResets: createStore(0),
  start: async () => ({ kind: "idle" }),
  run: done,
  restart: done,
  reset: done,
  terminalFetchFailures: createStore(0),
  terminalFetchFailureKind: createStore<FetchFailure | undefined>(undefined),
  ...overrides,
});

/**
 * 自動の npm install が解決せず、保存の操作が何もしない、偽物の Instance を作る。
 *
 * @param overrides - 差し替えるメンバー
 * @returns 既定値に overrides を重ねた Instance
 */
export const fakeInstance = (overrides: Partial<Instance> = {}): Instance => ({
  install: pending(),
  resolveInstall: noop,
  commands: [],
  exited: new WeakSet(),
  loadedPorts: new Set(),
  run: 0,
  overdue: false,
  screenTimer: undefined,
  log: createLogTerminal(),
  commandQueue: Promise.resolve(),
  touched: false,
  disposed: false,
  restarting: false,
  staged: false,
  installSkipped: false,
  installTimedOut: false,
  stopSaving: noop,
  requestSave: noop,
  saveNow: done,
  cancelPendingWrites: noop,
  unregisterBridge: noop,
  ...overrides,
});

/**
 * 偽物の SessionState を作る。recordSaver は何も保存せず、待つ操作はすぐに解決する。
 *
 * @param overrides - 差し替えるメンバー。current を渡すと、workspace のログと端末もその current のものになる
 * @returns 既定値に overrides を重ねた状態
 */
export const fakeSessionState = (overrides: Partial<SessionState> = {}): SessionState => {
  const current = overrides.current ?? fakeInstance();
  return {
    project: nodeDefaultProject,
    embedded: false,
    bridge: { register: unsubscribe, ready: done, dispose: noop },
    boot: pending,
    recordSaver: {
      hasSaved: createStore(false),
      saveFailed: createStore(false),
      overLimit: createStore(false),
      savePending: createStore(false),
      unsavedPaths: createStore<ReadonlySet<string>>(new Set()),
      unsavablePaths: createStore<ReadonlySet<string>>(new Set()),
      savedAt: createStore(undefined),
      writesSettled: async () => undefined,
      settled: async () => undefined,
      markFailed: noop,
      isSavedUpTo: () => true,
      noteChange: noop,
      beginWrite: () => noop,
      writeBoundary: () => 0,
      clearFailedWrite: noop,
      clearFailedWrites: noop,
      changeCount: () => 0,
      persist: noop,
      rewriteIfUnsaved: noop,
      clear: done,
      conflicted: createStore(false),
      keep: noop,
      changedElsewhere: async () => false,
    },
    startup: createStore<Startup>({ kind: "started" }),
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
    versionChanged: createStore(false),
    busy: createStore(false),
    sqlQuery: createStore(""),
    sqlResets: createStore(0),
    workspace: createStore<WorkspaceState>({
      log: current.log.log,
      terminal: current.log.terminal,
    }),
    current,
    bootFiles: {},
    lastRead: undefined,
    visitorActed: false,
    sqlChangedWhileRelaunching: false,
    resetting: false,
    ...overrides,
  };
};
