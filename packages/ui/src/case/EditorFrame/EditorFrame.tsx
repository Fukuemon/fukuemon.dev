import type { ReactNode } from "react";

import { type TabItem, Tabs } from "../../base/Tabs/Tabs";
import { type CodeThemeName, type VsCodeTheme, toVsCodeTheme } from "../../tokens/code-theme";
import { ToolPane, type ToolPaneState } from "../ToolPane/ToolPane";

/** 開いたファイルの 1 つ。 */
export type EditorFile = Pick<TabItem, "id" | "label">;

export type EditorFrameProps = {
  title?: string;
  files: readonly EditorFile[];
  selectedId?: string;
  onSelect: (id: string) => void;
  /** 渡すと、ファイルのタブに閉じるボタンを付ける。 */
  onClose?: (id: string) => void;
  /** 渡すと、エディタの下の帯に出す（カーソルの位置、言語）。 */
  status?: ReactNode;
  /** ファイルのタブの並びの右に置く操作（操作の説明の `HelpButton`）。タブがあるときだけ出す。 */
  actions?: ReactNode;
  /** エンジンに渡すコードの色のテーマ。どちらにするかは呼ぶ側が決める。 */
  themeName?: CodeThemeName;
  /** 渡すと、エンジンの代わりに、待っている間の空の中身、読み込み中、エラーのどれかを出す。 */
  state?: Extract<ToolPaneState, { kind: "pending" | "loading" | "error" }>;
  /**
   * none のときは、エンジンを置く領域に最小の高さ（192px）を付けず、枠を置く側が決めた高さに合わせる。
   * 入力欄を低くして、結果の欄と縦に並べるときに使う。
   */
  minBodyHeight?: "default" | "none";
  /** 開いたファイルが無いときに、エンジンの代わりに出す案内。 */
  emptyMessage?: string;
  /** ファイルのタブの並びに付ける `data-testid`。 */
  tabsTestId?: string;
  /** エンジンを置く領域に付ける `data-testid`。 */
  bodyTestId?: string;
  /** 選んだファイルを開くエンジン。themeName から作った VS Code の形式のテーマを受け取る。 */
  children: (theme: VsCodeTheme, file: EditorFile) => ReactNode;
};

/**
 * ファイルのタブと、エディタのエンジンを置く枠。エンジンは持たず、ペインの面と等幅の文字の中に children を描く。
 * CSS の変数を読めるエンジンは面の色をそのまま継ぎ、色の値を求めるエンジンは children が受け取るテーマを使う（packages/ui/adr/0003-code-colors-from-tokens.md）。
 */
export function EditorFrame({
  title = "エディタ",
  files,
  selectedId,
  onSelect,
  onClose,
  status,
  actions,
  themeName = "light",
  state,
  minBodyHeight = "default",
  emptyMessage = "ファイルを選ぶと、ここに開きます。",
  tabsTestId,
  bodyTestId,
  children,
}: EditorFrameProps) {
  const selected = files.find((file) => file.id === selectedId) ?? files[0];
  const paneState: ToolPaneState =
    state ??
    (selected === undefined ? { kind: "empty", message: emptyMessage } : { kind: "ready" });
  const theme = toVsCodeTheme(themeName);

  return (
    <ToolPane footer={status} state={paneState} title={title}>
      {selected !== undefined && (
        <Tabs
          items={files.map((file) => ({
            id: file.id,
            label: file.label,
            closable: onClose !== undefined,
            content: (
              // スクロールはエンジンが持つ。枠でもスクロールさせると、スクロールバーが 2 重になる
              <div
                data-testid={bodyTestId}
                className={`flex min-w-0 flex-1 flex-col overflow-hidden bg-surface-pane font-mono text-code-compact text-code-text ${minBodyHeight === "none" ? "min-h-0" : "min-h-48"}`}
              >
                {file.id === selected.id && children(theme, file)}
              </div>
            ),
          }))}
          band="subtle"
          density="compact"
          end={actions}
          label="開いたファイル"
          onClose={onClose}
          onSelect={onSelect}
          panel="flush"
          selectedId={selected.id}
          testId={tabsTestId}
        />
      )}
    </ToolPane>
  );
}
