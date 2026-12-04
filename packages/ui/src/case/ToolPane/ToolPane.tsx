import { clsx } from "clsx";
import { type ReactNode, useId } from "react";

import { Loading } from "../../base/Loading/Loading";
import { Notice } from "../../base/Notice/Notice";

/**
 * 領域の中身の状態。loading と error の間は、中身の代わりに待ちの印か誤りの知らせを出す。
 * pending の間は、題だけを出し、操作、題の下の帯（toolbar）、中身、下の帯（footer）を出さない。待ちの印は画面全体の `PageLoading` に任せる。
 * 画面の全ての領域が同じ処理を待つときに使う（packages/ui/DesignDoc.md の「書体、色、影、コンポーネントの形」）。
 */
export type ToolPaneState =
  | { kind: "ready" }
  | { kind: "pending" }
  | { kind: "empty"; message: string }
  | { kind: "loading"; label: string }
  | { kind: "error"; title: string; message?: string };

export type ToolPaneProps = {
  /** 領域の読み上げる名前。画面には出さない。 */
  title: string;
  /** 中身の上に、右に寄せて 1 行で置く操作。 */
  actions?: ReactNode;
  /** 中身の上に置く帯（ファイルのタブ、URL の欄）。 */
  toolbar?: ReactNode;
  /** 中身の下に置く 1 行の帯（カーソルの位置、言語）。ready のときだけ出す。 */
  footer?: ReactNode;
  state?: ToolPaneState;
  /**
   * code はペインの面と等幅の文字で中身を描く。エディタと端末のエンジンを置く領域に使う。
   * sidebar は面を `surface-pane-subtle` で塗り、隣のペインと塗りで分ける。PC の配置のファイルの一覧に使う。
   */
  surface?: "plain" | "code" | "sidebar";
  /** 中身の領域に付ける `data-testid`。空、読み込み中、エラーの知らせも、この領域に出す。 */
  bodyTestId?: string;
  children?: ReactNode;
};

/**
 * コードを動かす画面の 1 つの領域。操作と中身を、角を丸めない面に縦に積む。題は読み上げだけに残し、見出しの帯を出さない。隣のペインとは間を空けず、仕切りの罫で分ける（packages/ui/design/components.md）。
 * 中身の空、読み込み中、エラーの状態を、どの領域でも同じ形で出す。
 * 文字と帯は、コードを動かす画面の密度にする（操作の行 28px、下の帯 24px と 12px。apps/playground/adr/0009-dense-text-and-targets.md）。
 * ToolPane は高さを指定しない。中身だけをスクロールさせるときは、親を高さの決まった縦方向の flex か grid にする。
 * スクロールさせる要素は、中身として渡す側が `min-h-0 flex-1 overflow-y-auto` を付けて用意する。
 * フォーカスできるスクロールさせる要素は、`focus-ring-frame` を付けた要素の直下に 1 つだけ置く（packages/ui/adr/0007-inset-focus-ring.md）。
 */
export function ToolPane({
  title,
  actions,
  toolbar,
  footer,
  state = { kind: "ready" },
  surface = "plain",
  bodyTestId,
  children,
}: ToolPaneProps) {
  const titleId = useId();
  // 条件で出す操作は false か null で渡るので、描くものが無いときは操作の行を出さない
  const hasActions =
    actions !== undefined && actions !== null && actions !== false && state.kind !== "pending";
  return (
    <section
      aria-labelledby={titleId}
      className={clsx(
        "flex min-h-0 min-w-0 flex-col overflow-hidden text-text",
        surface === "sidebar"
          ? "bg-surface-pane-subtle scroll-fade-pane-subtle hover-on-pane-subtle"
          : "bg-surface-pane scroll-fade-pane",
        // 面の塗りが消えるハイコントラストのときだけ、枠でペインを区切る（packages/ui/design/components.md）
        "forced-colors:border",
      )}
    >
      <h2 className="sr-only" id={titleId}>
        {title}
      </h2>
      {hasActions && (
        <div className="flex min-h-7 items-center justify-end pr-1 pointer-coarse:min-h-11 pointer-coarse:gap-3 pointer-coarse:pr-1.5">
          {actions}
        </div>
      )}
      {state.kind !== "pending" && toolbar}
      <div
        className={clsx(
          "flex min-h-0 min-w-0 flex-1 flex-col",
          surface === "code" && state.kind === "ready"
            ? "bg-surface-pane font-mono text-code-compact text-code-text"
            : surface === "sidebar"
              ? "bg-surface-pane-subtle"
              : "bg-surface-pane",
        )}
        data-testid={bodyTestId}
      >
        {state.kind === "ready" && children}
        {state.kind === "empty" && (
          <p className="p-3 text-body-compact text-text-secondary">{state.message}</p>
        )}
        {state.kind === "loading" && (
          <div className="p-3">
            <Loading density="compact" label={state.label} />
          </div>
        )}
        {state.kind === "error" && (
          <div className="p-3">
            <Notice density="compact" isAlert title={state.title} tone="danger">
              {state.message}
            </Notice>
          </div>
        )}
      </div>
      {state.kind === "ready" && footer !== undefined && (
        <div className="flex min-h-6 items-center justify-between gap-4 px-3 text-compact text-text-secondary">
          {footer}
        </div>
      )}
    </section>
  );
}
