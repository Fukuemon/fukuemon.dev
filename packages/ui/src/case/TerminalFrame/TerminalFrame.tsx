import type { ReactNode } from "react";

import { type CodeThemeName, type VsCodeTheme, toVsCodeTheme } from "../../tokens/code-theme";
import { ToolPane, type ToolPaneState } from "../ToolPane/ToolPane";
import styles from "./TerminalFrame.module.css";

/** TerminalFrame の props。title は省くと「端末」、themeName は省くと light になる。 */
export type TerminalFrameProps = {
  /** 端末の領域の読み上げる名前。動かしているコマンドやシェルの名前を書く。画面には出さない。 */
  title?: string;
  /** 中身の上の行に、右に寄せて並べる操作（端末を消す、起動し直す）。 */
  actions?: ReactNode;
  /** エンジンに渡すコードの色のテーマ。どちらにするかは呼ぶ側が決める。 */
  themeName?: CodeThemeName;
  /** 渡すと、エンジンの代わりに、待っている間の空の中身、読み込み中、エラーのどれかを出す。 */
  state?: Extract<ToolPaneState, { kind: "pending" | "loading" | "error" }> | undefined;
  /** 端末のエンジン。themeName から作った VS Code の形式のテーマを受け取り、`terminal.*` の色を使う。 */
  children: (theme: VsCodeTheme) => ReactNode;
};

/**
 * 端末のエンジンを置く枠。エンジンは持たず、ペインの面と等幅の文字の中に children を描く。
 * 色の値を求めるエンジン（xterm.js など）は、children が受け取るテーマを使う（packages/ui/adr/code-colors-from-tokens.md）。
 *
 * @param props - 端末の名前、操作と、エンジンを描く関数
 * @returns 端末の領域の `<section>` 要素。state を渡したときは children の結果を描かない
 * @example
 * ```tsx
 * <TerminalFrame title="シェル">{(theme) => <Terminal theme={theme} />}</TerminalFrame>
 * ```
 */
export function TerminalFrame({
  title = "端末",
  actions,
  themeName = "light",
  state,
  children,
}: TerminalFrameProps) {
  return (
    <ToolPane actions={actions} state={state ?? { kind: "ready" }} surface="code" title={title}>
      <div className={styles["body"]}>{children(toVsCodeTheme(themeName))}</div>
    </ToolPane>
  );
}
