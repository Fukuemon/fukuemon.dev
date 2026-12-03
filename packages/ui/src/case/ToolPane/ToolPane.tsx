import { clsx } from "clsx";
import { type ReactNode, useId } from "react";

import { Loading } from "../../base/Loading/Loading";
import { Notice } from "../../base/Notice/Notice";

/**
 * 領域の中身の状態。loading と error の間は、中身の代わりに待ちの印か誤りの知らせを出す。
 * pending の間は、題だけを出し、操作、題の下の帯（toolbar）、中身、下の帯（footer）を出さない。待ちの印は画面全体の `PageLoading` に任せる。
 * 画面の全ての領域が同じ処理を待つときに使う（packages/ui/DesignDoc.md の「画面ごとのコンポーネント」）。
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
  /** 領域の操作。`actionsPlacement` で置き場を選ぶ。 */
  actions?: ReactNode;
  /**
   * row は、中身の上に、操作だけを右に寄せた 1 行を置く。
   * overlay は、行を足さず、中身の先頭の帯（端末のタブの並び）の右端に重ねる。中身が出ている（ready）ときだけ出し、読み上げの順は中身の後にする。
   * 中身の先頭の帯の右に、操作の幅の空きを取るのは呼ぶ側である。
   */
  actionsPlacement?: "row" | "overlay";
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
  children?: ReactNode;
};

/**
 * コードを動かす画面の 1 つの領域。操作と中身を、角を丸めない面に縦に積む。題は読み上げだけに残し、見出しの帯を出さない。隣のペインとは間を空けず、仕切りの罫で分ける（docs/adr/0091-flush-panes-in-playground.md）。
 * 中身の空、読み込み中、エラーの状態を、どの領域でも同じ形で出す。
 * 文字と帯は、コードを動かす画面の密度にする（操作の行 28px、下の帯 24px と 12px。docs/adr/0062-dense-text-and-targets-in-playground.md）。
 * ToolPane は高さを指定しない。中身だけをスクロールさせるときは、親を高さの決まった縦方向の flex か grid にする。
 * スクロールさせる要素は、中身として渡す側が `min-h-0 flex-1 overflow-y-auto` を付けて用意する。
 * フォーカスできるスクロールさせる要素は、`focus-ring-frame` を付けた要素の直下に 1 つだけ置く（docs/adr/0079-inset-focus-ring-in-dense-panes.md）。
 */
export function ToolPane({
  title,
  actions,
  toolbar,
  footer,
  state = { kind: "ready" },
  surface = "plain",
  actionsPlacement = "row",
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
        // constraint: 位置を指定すると、親の包みが内側に引くフォーカスの輪の上に面が描かれ、輪が隠れる。重ねる操作の基準にするときだけ指定する
        actionsPlacement === "overlay" && "relative",
        surface === "sidebar"
          ? "bg-surface-pane-subtle scroll-fade-pane-subtle"
          : "bg-surface-pane scroll-fade-pane",
        // 面の塗りが消えるハイコントラストのときだけ、枠でペインを区切る（docs/adr/0091-flush-panes-in-playground.md）
        "forced-colors:border",
      )}
    >
      <h2 className="sr-only" id={titleId}>
        {title}
      </h2>
      {hasActions && actionsPlacement === "row" && (
        <div className="flex min-h-7 items-center justify-end pr-1 pointer-coarse:min-h-11">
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
      {hasActions && actionsPlacement === "overlay" && state.kind === "ready" && (
        // 見た目は右上に重ね、読み上げと Tab のキーの順は中身の後にする
        <div className="absolute top-0.5 right-1 z-10 flex items-center pointer-coarse:top-0">
          {actions}
        </div>
      )}
      {state.kind === "ready" && footer !== undefined && (
        <div className="flex min-h-6 items-center justify-between gap-4 px-3 text-compact text-text-secondary">
          {footer}
        </div>
      )}
    </section>
  );
}
