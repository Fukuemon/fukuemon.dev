import type { BootFailureReason, FileEntry, NodeRuntime, Store } from "@fukuemon/node-runtime";
import type { SqlResponse } from "@fukuemon/sql-runtime";
import type { WorkerSqlDatabase } from "@fukuemon/sql-runtime/worker";
import { type ActionDispatch, createContext, use, useSyncExternalStore } from "react";

import type { EditorStates } from "../../../shared/code-editor/editor-states";
import type { PendingResetState } from "../../../shared/store/pending-reset";
import { createStore } from "../../../shared/store/store";
import { useStore } from "../../../shared/store/useStore";
import type { NodePendingReset } from "../session/pending-reset.adapter";
import type { Selection, SelectionAction } from "./selection.logic";
import type { CommandLog, ShellTerminal } from "../session/launch/log-terminal.adapter";
import type { NodeSession } from "../session/session.adapter";
import type {
  NodeProject,
  PreviousPort,
  RuntimeResult,
  ServerFailure,
  Startup,
  WorkspaceState,
} from "../session/session-state.logic";

/** 開いたプロジェクト、実行環境の起動の Promise、SQL のペインの入力欄の SQL と、その元に戻す履歴の入れ物、ページの PGlite。 */
export type RuntimeValue = {
  project: NodeProject;
  /** 記事の埋め込みの枠か。真のときは起動の Promise を待たず、workspace から今の状態を読む。 */
  embedded?: boolean;
  runtime: Promise<RuntimeResult>;
  /** ペインが起動の Promise を待たずに読める、今の実行環境とファイル操作の状態。 */
  workspace?: Store<WorkspaceState>;
  /** 記事の枠でまだ起動していない実行環境の起動を始める。 */
  start?: () => Promise<RuntimeResult>;
  sqlQuery: Store<string>;
  setSqlQuery: (sql: string) => void;
  /** 配置が替わって SQL のペインを作り直しても、入力欄の元に戻す履歴とカーソルを残すための入れ物。 */
  sqlEditorStates: EditorStates;
  /** 初期の状態に戻した回数。SQL のペインは、増えたときに入力欄の元に戻す履歴を消す。 */
  sqlResets: Store<number>;
  /** SQL のペインの実行が終わるたびに呼ぶ。resets は、実行を始めたときの初期の状態に戻した回数。 */
  onSqlRun?: ((resets: number, response: SqlResponse) => void) | undefined;
  /** DB を使うプロジェクトのときだけある、ページの PGlite。SQL のペインと Node のコードが共有し、起動し直しても変わらない。 */
  database?: WorkerSqlDatabase;
  /** 保存が通っていない変更があるパス。 */
  unsavedPaths?: NodeSession["unsavedPaths"];
  /** 中身が保存されないファイルのパス。 */
  unsavablePaths?: NodeSession["unsavablePaths"];
  /** 今の実行環境の起動の進み。 */
  startup: Store<Startup>;
  /** 確認を出さない「初期の状態に戻す」の確定待ち。確定待ちの間は、ファイルと SQL の入力欄に初期の内容を出す。 */
  pendingReset?: NodePendingReset | undefined;
  /** 今の実行で、プレビューに画面が出たか。 */
  screenShown?: NodeSession["screenShown"] | undefined;
  /** 今の実行のサーバーの起動の失敗。 */
  serverFailure?: NodeSession["serverFailure"] | undefined;
  /** 前からあるサーバーの画面に戻すために、段階の表示を外しているか。 */
  uncovered?: NodeSession["uncovered"] | undefined;
  /** 今の実行の起動のコマンドの画面と数えないポート。 */
  previousPorts?: NodeSession["previousPorts"] | undefined;
  /** 画面を戻すときに出すポート。 */
  restoredPort?: NodeSession["restoredPort"] | undefined;
  /** 今の実行の起動のコマンドが待ち受けたか。 */
  commandListening?: NodeSession["commandListening"] | undefined;
  /** port の画面の読み込みが成功したときに呼ぶ。 */
  onScreenShown?: ((port: number) => void) | undefined;
  /** port の iframe の読み込みが上限までに終わらなかったときに呼ぶ。 */
  onScreenTimedOut?: ((port: number) => void) | undefined;
  /** 実行環境を再起動する。 */
  onRestart?: (() => void) | undefined;
  /** 実行環境の起動し直しか、初期の状態に戻す操作の途中か。 */
  busy?: NodeSession["busy"] | undefined;
};

/** 開いたプロジェクトと実行環境を画面に配る。provider が無いときは null で、読むフックは例外を投げる。 */
export const RuntimeContext = createContext<RuntimeValue | null>(null);

/** 画面の選択の状態と、それを変える dispatch。 */
export type SelectionValue = { selection: Selection; dispatch: ActionDispatch<[SelectionAction]> };

/** 選択の状態を画面に配る。provider が無いときは null で、`useSelection` は例外を投げる。 */
export const SelectionContext = createContext<SelectionValue | null>(null);

const NO_TERMINAL: ShellTerminal = {
  output: { read: () => "", subscribe: () => () => undefined },
  write: () => undefined,
  resize: () => undefined,
};
const NO_PENDING_FILES = createStore<NodeRuntime["files"] | undefined>(undefined);
const NO_PENDING_SQL = createStore<string | undefined>(undefined);
const NO_PENDING_STATE = createStore<PendingResetState>("none");
const NO_COMMITS = createStore(0);
const NOT_SHOWN = createStore(false);
const NOT_BUSY = createStore(false);
const NO_FAILURE = createStore<ServerFailure | undefined>(undefined);
const NOT_UNCOVERED = createStore(false);
const NO_RESTORED_PORT = createStore<number | undefined>(undefined);
const NOT_LISTENING = createStore(false);
const NO_PREVIOUS_PORTS = createStore<ReadonlyMap<number, PreviousPort>>(new Map());
const NO_UNSAVED = createStore<ReadonlySet<string>>(new Set());
const NO_TREE = createStore<readonly FileEntry[] | undefined>(undefined);
const NO_LAUNCHED = createStore<Promise<unknown> | undefined>(undefined);
const NO_WORKSPACE = createStore<WorkspaceState>({ log: createStore([]), terminal: NO_TERMINAL });

/** `useRuntime` が返す、今の実行環境とファイル操作、端末の状態。 */
export type RuntimeSnapshot = {
  project: NodeProject;
  embedded: boolean;
  runtime?: NodeRuntime | undefined;
  files?: NodeRuntime["files"] | undefined;
  editorFiles?: NodeRuntime["files"] | undefined;
  log?: CommandLog | undefined;
  terminal?: ShellTerminal | undefined;
  reason?: BootFailureReason | undefined;
  start?: (() => Promise<RuntimeResult>) | undefined;
};

/**
 * 実行環境とファイル操作の状態を返す。
 * 単独のページでは起動の Promise を `use` で待ち、待つ間はペインの Suspense の fallback を出す。
 * 記事の枠では Promise を待たず `workspace` の store から読み、起動の前と途中も入力を途切れさせない。
 * keepsInput を true にすると、単独のページでも、確定待ちと確定の間と、確定で起動し直した実行環境は `workspace` から読む。
 */
export function useRuntime({ keepsInput = false }: { keepsInput?: boolean } = {}): RuntimeSnapshot {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  const workspaceStore = value.workspace ?? NO_WORKSPACE;
  const workspace = useSyncExternalStore(
    workspaceStore.subscribe,
    workspaceStore.getSnapshot,
    workspaceStore.getSnapshot,
  );
  const pendingStore = value.pendingReset?.files ?? NO_PENDING_FILES;
  const pendingFiles = useSyncExternalStore(
    pendingStore.subscribe,
    pendingStore.getSnapshot,
    pendingStore.getSnapshot,
  );
  const stateStore = value.pendingReset?.state ?? NO_PENDING_STATE;
  const pendingState = useSyncExternalStore(
    stateStore.subscribe,
    stateStore.getSnapshot,
    stateStore.getSnapshot,
  );
  const launchedStore = value.pendingReset?.launched ?? NO_LAUNCHED;
  const launched = useSyncExternalStore(
    launchedStore.subscribe,
    launchedStore.getSnapshot,
    launchedStore.getSnapshot,
  );
  // constraint: 確定の後も use に戻さない。戻すと読み込みの表示が一瞬出て、入力欄がフォーカスを失う
  const readsWorkspace = keepsInput && (pendingState !== "none" || launched === value.runtime);
  if (value.embedded || readsWorkspace) {
    return {
      project: value.project,
      embedded: value.embedded === true,
      runtime: workspace.runtime,
      files: pendingFiles ?? workspace.files,
      editorFiles: pendingFiles ?? workspace.editorFiles,
      log: workspace.log,
      terminal: workspace.terminal,
      reason: workspace.reason,
      start: value.start,
    };
  }
  const result = use(value.runtime);
  if (result.kind === "running") {
    return {
      project: value.project,
      embedded: false,
      runtime: result.runtime,
      files: pendingFiles ?? result.runtime.files,
      editorFiles: pendingFiles ?? result.editorFiles ?? result.runtime.files,
      log: result.log,
      terminal: result.terminal,
      start: value.start,
    };
  }
  if (result.kind === "idle") throw new Error("起動していない実行環境を useRuntime で読んだ");
  return {
    project: value.project,
    embedded: false,
    reason: result.reason,
    start: value.start,
  };
}

/** 今の実行環境のファイルのツリー。起動の Promise を待たず、読めるまでは undefined を返す。 */
export function useFileTree() {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  const workspace = useStore(value.workspace ?? NO_WORKSPACE);
  const pendingFiles = useStore(value.pendingReset?.files ?? NO_PENDING_FILES);
  return useStore((pendingFiles ?? workspace.files)?.tree ?? NO_TREE);
}

/** 今の実行の、プレビューに画面が出たか、段階の表示を外しているか、サーバーの起動の失敗と、画面と数えないポート。 */
export function useServerStartup(): {
  screenShown: boolean;
  uncovered: boolean;
  failure: ServerFailure | undefined;
  previousPorts: ReadonlyMap<number, PreviousPort>;
  restoredPort: number | undefined;
  commandListening: boolean;
} {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  const shown = value.screenShown ?? NOT_SHOWN;
  const uncovered = value.uncovered ?? NOT_UNCOVERED;
  const failure = value.serverFailure ?? NO_FAILURE;
  const previous = value.previousPorts ?? NO_PREVIOUS_PORTS;
  const restored = value.restoredPort ?? NO_RESTORED_PORT;
  const listening = value.commandListening ?? NOT_LISTENING;
  return {
    screenShown: useSyncExternalStore(shown.subscribe, shown.getSnapshot, shown.getSnapshot),
    uncovered: useSyncExternalStore(
      uncovered.subscribe,
      uncovered.getSnapshot,
      uncovered.getSnapshot,
    ),
    failure: useSyncExternalStore(failure.subscribe, failure.getSnapshot, failure.getSnapshot),
    previousPorts: useSyncExternalStore(
      previous.subscribe,
      previous.getSnapshot,
      previous.getSnapshot,
    ),
    restoredPort: useSyncExternalStore(
      restored.subscribe,
      restored.getSnapshot,
      restored.getSnapshot,
    ),
    commandListening: useSyncExternalStore(
      listening.subscribe,
      listening.getSnapshot,
      listening.getSnapshot,
    ),
  };
}

/** プレビューに画面が出たことを知らせる関数。provider が渡さないときは undefined である。 */
export function useScreenShown(): ((port: number) => void) | undefined {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  return value.onScreenShown;
}

/** プレビューの読み込みが時間切れになったことを知らせる関数。provider が渡さないときは undefined である。 */
export function useScreenTimedOut(): ((port: number) => void) | undefined {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  return value.onScreenTimedOut;
}

/**
 * 実行環境を再起動する関数と、起動し直しの途中か。関数は、provider が渡さないときは undefined である。
 * busy は描いた時点の値で、isBusy は呼んだ時点の値を返す。
 */
export function useRestart(): {
  onRestart: (() => void) | undefined;
  busy: boolean;
  isBusy: () => boolean;
} {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  const store = value.busy ?? NOT_BUSY;
  const busy = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return { onRestart: value.onRestart, busy, isBusy: store.getSnapshot };
}

/** SQL のペインの入力欄の元に戻す履歴の入れ物と、初期の状態に戻した回数と、実行の終わりを知らせる関数。 */
export function useSqlEditorHistory(): {
  editorStates: EditorStates;
  resets: number;
  onSqlRun: RuntimeValue["onSqlRun"];
} {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  const resets = useSyncExternalStore(
    value.sqlResets.subscribe,
    value.sqlResets.getSnapshot,
    value.sqlResets.getSnapshot,
  );
  return {
    editorStates: value.sqlEditorStates,
    resets,
    onSqlRun: value.onSqlRun,
  };
}

/** DB を使うプロジェクトの、ページの PGlite。DB を使わないプロジェクトでは undefined を返す。 */
export function useDatabase(): WorkerSqlDatabase | undefined {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  return value.database;
}

/** SQL のペインの入力欄の SQL と、替える関数。値は session.adapter.ts のモジュールが持ち、保存する。 */
export function useSqlQuery(): [string, (sql: string) => void] {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  const query = useSyncExternalStore(
    value.sqlQuery.subscribe,
    value.sqlQuery.getSnapshot,
    value.sqlQuery.getSnapshot,
  );
  const pendingStore = value.pendingReset?.sqlQuery ?? NO_PENDING_SQL;
  const pendingQuery = useSyncExternalStore(
    pendingStore.subscribe,
    pendingStore.getSnapshot,
    pendingStore.getSnapshot,
  );
  return [pendingQuery ?? query, value.setSqlQuery];
}

/** 描画を待たずに、今の戻した回数を読む関数を返す。 */
export function useCurrentSqlResets(): () => number {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  return value.sqlResets.getSnapshot;
}

/** 確定待ちの状態の Store。確定待ちを持たない provider では undefined である。 */
export function usePendingResetStore() {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  return value.pendingReset?.state;
}

/** 確定待ちの状態。確定待ちは、初期の内容を出している間 active である。 */
export function usePendingResetState(): { active: boolean; commits: number } {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  const state = value.pendingReset?.state ?? NO_PENDING_STATE;
  const commits = value.pendingReset?.commits ?? NO_COMMITS;
  return {
    active: useSyncExternalStore(state.subscribe, state.getSnapshot, state.getSnapshot) !== "none",
    commits: useSyncExternalStore(commits.subscribe, commits.getSnapshot, commits.getSnapshot),
  };
}

/** 起動し直しか、確定待ちの確定の途中は true である。 */
export function useReplacingRuntime(): boolean {
  const { busy } = useRestart();
  const committing = useStore(usePendingResetStore() ?? NO_PENDING_STATE) === "committing";
  return busy || committing;
}

/** 確定待ちの間は、確定を始めて true を返す。端末の入力を捨てるために使う。 */
export function useCommitPendingInput(): () => boolean {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  const pending = value.pendingReset;
  return () => {
    if (!pending || pending.state.getSnapshot() === "none") return false;
    void pending.commit();
    return true;
  };
}

/** 確定待ちを確定してから続けるときに呼ぶ。続けないときは false を返す。 */
export function useSettlePendingReset(): () => Promise<boolean> {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  const pending = value.pendingReset;
  return async () => (pending ? pending.commit() : true);
}

/** 保存が通っていない変更があるパス。provider が渡さないときは空である。 */
export function useUnsavedPaths(): ReadonlySet<string> {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  const paths = value.unsavedPaths ?? NO_UNSAVED;
  return useSyncExternalStore(paths.subscribe, paths.getSnapshot, paths.getSnapshot);
}

/** 中身が保存されないファイルのパス。provider が渡さないときは空である。 */
export function useUnsavablePaths(): ReadonlySet<string> {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  const paths = value.unsavablePaths ?? NO_UNSAVED;
  return useSyncExternalStore(paths.subscribe, paths.getSnapshot, paths.getSnapshot);
}

/** 今の実行環境の起動の進み。起動を待たずに読める。 */
export function useStartup(): Startup {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  return useSyncExternalStore(
    value.startup.subscribe,
    value.startup.getSnapshot,
    value.startup.getSnapshot,
  );
}

/** 選択の状態と dispatch を読む。`SelectionContext` の provider の外では例外を投げる。 */
export function useSelection(): SelectionValue {
  const value = use(SelectionContext);
  if (!value) throw new Error("SelectionContext の provider が無い");
  return value;
}

const runtimeKeys = new WeakMap<NodeRuntime, number>();
let nextRuntimeKey = 0;

/**
 * 実行環境ごとに違う番号。起動し直した後に、エディタを新しい実行環境につなぎ直すための key に使う。
 * Suspense は、起動を待つ間にペインを隠すだけで、Effect の後始末を呼ばないので、key を変えないとエディタが古い実行環境に書き込む。
 */
export function runtimeKey(runtime: NodeRuntime | undefined): string {
  if (!runtime) return "read-only";
  let key = runtimeKeys.get(runtime);
  if (key === undefined) {
    key = nextRuntimeKey++;
    runtimeKeys.set(runtime, key);
  }
  return String(key);
}
