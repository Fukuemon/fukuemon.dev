import type { ReactNode } from "react";

import { type CodeThemeName, type VsCodeTheme, toVsCodeTheme } from "../../tokens/code-theme";
import { ToolPane, type ToolPaneState } from "../ToolPane/ToolPane";

export type TerminalFrameProps = {
  /** 端末の領域の読み上げる名前。動かしているコマンドやシェルの名前を書く。画面には出さない。 */
  title?: string;
  /** 中身の先頭の帯（プロセスのタブの並び）の右端に重ねる操作（端末を足す、起動し直す）。帯の右に操作の幅の空きを取るのは呼ぶ側である。読み込み中とエラーでは出さない。 */
  actions?: ReactNode;
  /** エンジンに渡すコードの色のテーマ。どちらにするかは呼ぶ側が決める。 */
  themeName?: CodeThemeName;
  /** 渡すと、エンジンの代わりに、待っている間の空の中身、読み込み中、エラーのどれかを出す。 */
  state?: Extract<ToolPaneState, { kind: "pending" | "loading" | "error" }>;
  /** 端末のエンジン。themeName から作った VS Code の形式のテーマを受け取り、`terminal.*` の色を使う。 */
  children: (theme: VsCodeTheme) => ReactNode;
};

/**
 * 端末のエンジンを置く枠。エンジンは持たず、コードの面の色と等幅の文字の中に children を描く。
 * 色の値を求めるエンジン（xterm.js など）は、children が受け取るテーマを使う（docs/adr/0022-code-colors-from-tokens.md）。
 */
export function TerminalFrame({
  title = "端末",
  actions,
  themeName = "light",
  state,
  children,
}: TerminalFrameProps) {
  return (
    <ToolPane
      actions={actions}
      actionsPlacement="overlay"
      state={state ?? { kind: "ready" }}
      surface="code"
      title={title}
    >
      <div className="flex min-h-48 min-w-0 flex-1 flex-col overflow-hidden">
        {children(toVsCodeTheme(themeName))}
      </div>
    </ToolPane>
  );
}
