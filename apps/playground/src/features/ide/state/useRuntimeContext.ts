import type { BootFailureReason, NodeRuntime, Store } from "@fukuemon/node-runtime";
import type { SqlDatabase, SqlResponse } from "@fukuemon/sql-runtime";
import { type ActionDispatch, createContext, use, useSyncExternalStore } from "react";

import type { EditorStates } from "../../../shared/code-editor/editor-states";
import { createStore } from "../../../shared/store/store";
import type { Selection, SelectionAction } from "./selection.logic";
import type { CommandLog, ShellTerminal } from "../session/launch/log-terminal.adapter";
import type { NodeSession } from "../session/session.adapter";
import type {
  NodeProject,
  RuntimeResult,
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
  database?: SqlDatabase;
  /** 保存が通っていない変更があるパス。 */
  unsavedPaths?: NodeSession["unsavedPaths"];
  /** 中身が保存されないファイルのパス。 */
  unsavablePaths?: NodeSession["unsavablePaths"];
  /** 今の実行環境の起動の進み。 */
  startup: Store<Startup>;
  /** install の前の注意。ターミナルのペインが、出しているかを読み、端末への入力を渡す。 */
  installWarning: NodeSession["installWarning"];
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
const NO_UNSAVED = createStore<ReadonlySet<string>>(new Set());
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
 */
export function useRuntime(): RuntimeSnapshot {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  const workspaceStore = value.workspace ?? NO_WORKSPACE;
  const workspace = useSyncExternalStore(
    workspaceStore.subscribe,
    workspaceStore.getSnapshot,
    workspaceStore.getSnapshot,
  );
  if (value.embedded) {
    return {
      project: value.project,
      embedded: true,
      runtime: workspace.runtime,
      files: workspace.files,
      editorFiles: workspace.editorFiles,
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
      files: result.runtime.files,
      editorFiles: result.editorFiles ?? result.runtime.files,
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
  return { editorStates: value.sqlEditorStates, resets, onSqlRun: value.onSqlRun };
}

/** DB を使うプロジェクトの、ページの PGlite。DB を使わないプロジェクトでは undefined を返す。 */
export function useDatabase(): SqlDatabase | undefined {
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
  return [query, value.setSqlQuery];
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

/** install の前の注意を出しているかと、シェルの端末への入力を読む関数。起動を待たずに読める。 */
export function useInstallWarning(): {
  shown: boolean;
  read: NodeSession["installWarning"]["read"];
} {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  const { shown, read } = value.installWarning;
  return {
    shown: useSyncExternalStore(shown.subscribe, shown.getSnapshot, shown.getSnapshot),
    read,
  };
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
