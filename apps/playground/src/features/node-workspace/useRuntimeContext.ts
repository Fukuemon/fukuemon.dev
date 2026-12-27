import type { BootFailureReason, NodeRuntime, Store } from "@fukuemon/node-runtime";
import type { SqlDatabase } from "@fukuemon/sql-runtime";
import { type ActionDispatch, createContext, use, useSyncExternalStore } from "react";

import type { EditorStates } from "../../shared/code-editor/editor-states";
import type { Selection, SelectionAction } from "./selection.logic";
import type { LogTerminal } from "./log-terminal.adapter";
import type { NodeSession } from "./session.adapter";
import type { NodeProject, RuntimeResult, Startup } from "./session-state.logic";

/** 開いたプロジェクト、実行環境の起動の Promise、SQL のペインの入力欄の SQL と、その元に戻す履歴の入れ物、ページの PGlite。値が変わるのは、実行環境を起動し直すときだけである。 */
export type RuntimeValue = {
  project: NodeProject;
  runtime: Promise<RuntimeResult>;
  sqlQuery: Store<string>;
  setSqlQuery: (sql: string) => void;
  /** 配置が替わって SQL のペインを作り直しても、入力欄の元に戻す履歴とカーソルを残すための入れ物。 */
  sqlEditorStates: EditorStates;
  /** 初期の状態に戻した回数。SQL のペインは、増えたときに入力欄の元に戻す履歴を消す。 */
  sqlResets: Store<number>;
  /** DB を使うプロジェクトのときだけある、ページの PGlite。SQL のペインと Node のコードが共有し、起動し直しても変わらない。 */
  database?: SqlDatabase;
  /** 今の実行環境の起動の進み。 */
  startup: Store<Startup>;
  /** install の前の注意。ログのペインが、出しているかを読み、端末への入力を渡す。 */
  installWarning: NodeSession["installWarning"];
};

export const RuntimeContext = createContext<RuntimeValue | null>(null);

export type SelectionValue = { selection: Selection; dispatch: ActionDispatch<[SelectionAction]> };

export const SelectionContext = createContext<SelectionValue | null>(null);

/**
 * 起動を待って、実行環境を返す。起動できなかったときは、runtime の代わりに理由を返し、ペインは初期ファイルを読み取り専用で出す。
 * 起動を待つ間は、呼んだペインの Suspense の fallback を出す。
 */
export function useRuntime():
  | {
      project: NodeProject;
      runtime: NodeRuntime;
      editorFiles: NodeRuntime["files"];
      log: LogTerminal;
      reason?: undefined;
    }
  | {
      project: NodeProject;
      runtime?: undefined;
      editorFiles?: undefined;
      log?: undefined;
      reason: BootFailureReason;
    } {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  const result = use(value.runtime);
  if (result.kind === "idle") throw new Error("起動していない実行環境を useRuntime で読んだ");
  return result.kind === "running"
    ? {
        project: value.project,
        runtime: result.runtime,
        editorFiles: result.editorFiles ?? result.runtime.files,
        log: result.log,
      }
    : { project: value.project, reason: result.reason };
}

/** SQL のペインの入力欄の元に戻す履歴の入れ物と、初期の状態に戻した回数。 */
export function useSqlEditorHistory(): { editorStates: EditorStates; resets: number } {
  const value = use(RuntimeContext);
  if (!value) throw new Error("RuntimeContext の provider が無い");
  const resets = useSyncExternalStore(
    value.sqlResets.subscribe,
    value.sqlResets.getSnapshot,
    value.sqlResets.getSnapshot,
  );
  return { editorStates: value.sqlEditorStates, resets };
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

/** install の前の注意を出しているかと、ログの端末への入力を読む関数。起動を待たずに読める。 */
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
