import type { FileEntry } from "@fukuemon/node-runtime";

import type { SqlSwitchItem } from "../../../shared/sql/SqlSwitch.view";
import { isWithin } from "./tree.logic";

/** 画面の選択の状態。開いたファイルと、選んだ項目は、作業ディレクトリからのパスで持つ。 */
export type Selection = {
  treeItem?: string | undefined;
  openFiles: readonly string[];
  activeFile?: string | undefined;
  preview?: number;
  /** HTTP の一覧で選んだ記録の id。 */
  exchange?: string;
  /** 下のパネルで選んだタブ。 */
  bottom?: BottomTab;
  /** 狭い配置の SQL のペインで選んだ項目。 */
  switched?: SqlSwitchItem;
  /** 「ログ」の中で選んだタブ。 */
  logTab?: LogTab;
  /** 「差分」をオンにしたときの、初期の状態に戻した回数。オフのときは undefined。回数が変わると、オンとみなさない。 */
  diffShownAt?: number | undefined;
};

/** 下のパネルのタブ。プレビュー、ログ、ターミナル、SQL、ER 図。プレビューは、上下の配置の下のパネルだけに並ぶ。 */
export type BottomTab = "preview" | "log" | "terminal" | "sql" | "er";

/** 「ログ」の中のタブ。ログ、コンソール、HTTP。 */
export type LogTab = "log" | "console" | "http";

/** 画面の選択の状態を変える操作。`renamed` と `removed` は、ツリーで項目の名前を変えたか、移したか、消したときに送る。 */
export type SelectionAction =
  | { type: "select-item"; path: string; isFile: boolean }
  | { type: "select-tab"; path: string }
  | { type: "close-tab"; path: string }
  | { type: "renamed"; from: string; to: string }
  | { type: "removed"; path: string }
  | { type: "select-preview"; port: number }
  | { type: "select-exchange"; id: string }
  | { type: "select-bottom"; tab: BottomTab }
  | { type: "select-log"; tab: LogTab }
  | { type: "select-switch"; item: SqlSwitchItem }
  | { type: "toggle-diff"; resets: number };

/** 開いた直後の選択。`open` のファイルだけを開き、ツリーでも選ぶ。 */
export const initialSelection = (open: string): Selection => ({
  treeItem: open,
  openFiles: [open],
  activeFile: open,
});

const move = (path: string, from: string, to: string) =>
  isWithin(path, from) ? to + path.slice(from.length) : path;

/**
 * 選択の状態を次の状態にする。ディレクトリを選んでもタブには開かない。
 * 閉じたタブが開いていたファイルなら、同じ位置か最後のタブを選ぶ。消した項目の下のファイルは、タブと選択から外す。
 */
export function selectionReducer(state: Selection, action: SelectionAction): Selection {
  switch (action.type) {
    case "select-item":
      if (!action.isFile) return { ...state, treeItem: action.path };
      return {
        ...state,
        treeItem: action.path,
        openFiles: state.openFiles.includes(action.path)
          ? state.openFiles
          : [...state.openFiles, action.path],
        activeFile: action.path,
      };
    case "select-tab":
      return { ...state, activeFile: action.path, treeItem: action.path };
    case "close-tab": {
      const index = state.openFiles.indexOf(action.path);
      const openFiles = state.openFiles.filter((path) => path !== action.path);
      const activeFile =
        state.activeFile === action.path
          ? openFiles[Math.min(index, openFiles.length - 1)]
          : state.activeFile;
      return { ...state, openFiles, activeFile };
    }
    case "renamed":
      return {
        ...state,
        // 名前を変えた項目を選ぶ。タブには開かない
        treeItem: action.to,
        openFiles: state.openFiles.map((path) => move(path, action.from, action.to)),
        activeFile: state.activeFile && move(state.activeFile, action.from, action.to),
      };
    case "removed": {
      const openFiles = state.openFiles.filter((path) => !isWithin(path, action.path));
      const activeFile =
        state.activeFile !== undefined && isWithin(state.activeFile, action.path)
          ? openFiles[0]
          : state.activeFile;
      const treeItem =
        state.treeItem !== undefined && isWithin(state.treeItem, action.path)
          ? undefined
          : state.treeItem;
      return { ...state, openFiles, activeFile, treeItem };
    }
    case "select-preview":
      return { ...state, preview: action.port };
    case "select-exchange":
      return { ...state, exchange: action.id };
    case "select-bottom":
      return { ...state, bottom: action.tab };
    case "select-log":
      return { ...state, logTab: action.tab };
    case "select-switch":
      return { ...state, switched: action.item };
    case "toggle-diff":
      return {
        ...state,
        diffShownAt: state.diffShownAt === action.resets ? undefined : action.resets,
      };
  }
}

/**
 * エディタのペインに出すタブと、選ぶタブ。端末のコマンドが消したか名前を変えたファイルは、ツリーから無くなった時点で出さない。
 * ツリーを読む前（entries が undefined）は、開いたファイルを全て出す。
 */
export function shownFiles(
  selection: Pick<Selection, "openFiles" | "activeFile">,
  entries: readonly FileEntry[] | undefined,
): { openFiles: readonly string[]; activeFile: string | undefined } {
  const existing = entries && new Set(entries.map((entry) => entry.path));
  const openFiles = selection.openFiles.filter((path) => existing?.has(path) ?? true);
  const activeFile =
    selection.activeFile !== undefined && openFiles.includes(selection.activeFile)
      ? selection.activeFile
      : openFiles[0];
  return { openFiles, activeFile };
}
