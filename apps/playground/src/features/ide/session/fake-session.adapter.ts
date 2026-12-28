/** テストで使う偽物。全部のメンバーを既定値で埋め、テストが見るメンバーだけを差し替える。 */
import type { NodeRuntime } from "@fukuemon/node-runtime";
import type { SqlDatabase } from "@fukuemon/sql-runtime";
import type { WorkerSqlDatabase } from "@fukuemon/sql-runtime/worker";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { createStore } from "../../../shared/store/store";
import { createLogTerminal, type ShellTerminal } from "./launch/log-terminal.adapter";
import type { NodeSession } from "./session.adapter";
import type {
  Instance,
  SessionBootNotice,
  SessionState,
  Startup,
  WorkspaceState,
} from "./session-state.logic";

const pending = <T>() => new Promise<T>(() => {});
const noop = () => {};
const done = async () => {};
const unsubscribe = () => noop;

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

export const fakeRuntime = (overrides: Partial<NodeRuntime> = {}): NodeRuntime => ({
  files: fakeRuntimeFiles(),
  processes: { list: createStore([]), get: () => undefined, start: pending, startShell: pending },
  ports: Object.assign(createStore([]), { attachPreview: unsubscribe }),
  httpExchanges: createStore([]),
  consoleEntries: createStore([]),
  startScript: pending,
  dispose: done,
  ...overrides,
});

export const fakeShellTerminal = (overrides: Partial<ShellTerminal> = {}): ShellTerminal => ({
  output: { read: () => "", subscribe: unsubscribe },
  write: noop,
  resize: noop,
  ...overrides,
});

export const fakeSqlDatabase = (overrides: Partial<SqlDatabase> = {}): SqlDatabase => ({
  status: createStore({ kind: "ready" }),
  run: async () => ({ results: [], ms: 0 }),
  ...overrides,
});

export const fakeWorkerSqlDatabase = (
  overrides: Partial<WorkerSqlDatabase> = {},
): WorkerSqlDatabase => ({
  ...fakeSqlDatabase(),
  phase: createStore({ kind: "idle" }),
  load: done,
  clear: done,
  exchange: async () => ({ message: new Uint8Array() }),
  close: noop,
  ...overrides,
});

export const fakeNodeSession = (overrides: Partial<NodeSession> = {}): NodeSession => ({
  project: nodeDefaultProject,
  projectName: "todo-app",
  materialId: "node-http",
  runtime: createStore(pending()),
  workspace: createStore<WorkspaceState>({ log: createStore([]), terminal: fakeShellTerminal() }),
  canSave: true,
  saveFailed: createStore(false),
  overLimit: createStore(false),
  savePending: createStore(false),
  savedAt: createStore(undefined),
  save: async () => ({ result: "saved", reruns: false }),
  restartReadFailed: createStore(false),
  bootFailed: createStore(false),
  hasSaved: createStore(false),
  versionChanged: createStore(false),
  commandFailed: createStore(false),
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
  installWarning: { shown: createStore(false), read: noop },
  ...overrides,
});

export const fakeInstance = (overrides: Partial<Instance> = {}): Instance => ({
  install: pending(),
  resolveInstall: noop,
  commands: [],
  log: createLogTerminal(),
  commandQueue: Promise.resolve(),
  touched: false,
  disposed: false,
  staged: false,
  holdsDisk: false,
  stopSaving: noop,
  requestSave: noop,
  saveNow: done,
  cancelPendingWrites: noop,
  unregisterBridge: noop,
  ...overrides,
});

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
      savedAt: createStore(undefined),
      writesSettled: async () => undefined,
      settled: async () => undefined,
      markFailed: noop,
      isSavedUpTo: () => true,
      noteChange: noop,
      beginWrite: () => noop,
      clearFailedWrite: noop,
      clearFailedWrites: noop,
      changeCount: () => 0,
      persist: noop,
      rewriteIfUnsaved: noop,
      clear: done,
    },
    startup: createStore<Startup>({ kind: "started" }),
    commandFailed: createStore(false),
    bootFailed: createStore(false),
    bootNotice: createStore<SessionBootNotice | undefined>(undefined),
    restartReadFailed: createStore(false),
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
    pendingDiskDisposes: 0,
    ...overrides,
  };
};
