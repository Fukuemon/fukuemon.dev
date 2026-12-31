import { clsx } from "clsx";
import { type ReactNode, useId } from "react";

import type { ElementMark } from "../../base/element-mark";
import { Loading } from "../../base/Loading/Loading";
import { Notice } from "../../base/Notice/Notice";
import styles from "./ToolPane.module.css";

/**
 * 領域の中身の状態。loading と error の間は、中身の代わりに待ちの印か誤りの知らせを出す。
 * pending の間は、題だけを出し、操作、題の下の帯（toolbar）、中身、下の帯（footer）を出さない。待ちの印は画面全体の `PageLoading` に任せる。
 * 画面の全ての領域が同じ処理を待つときに使う（packages/ui/DesignDoc.md の「書体、色、影、コンポーネントの形」）。
 */
export type ToolPaneState =
  | { kind: "ready" }
  | { kind: "pending"; content?: ReactNode | undefined }
  | { kind: "empty"; message: string }
  | { kind: "loading"; label: string }
  | { kind: "error"; title: string; message?: string };

/** ToolPane の props。state は省くと ready、surface は省くと plain になる。 */
export type ToolPaneProps = {
  /** 領域の読み上げる名前。画面には出さない。 */
  title: string;
  /** 中身の上に、右に寄せて 1 行で置く操作。 */
  actions?: ReactNode | undefined;
  /** 中身の上に置く帯（ファイルのタブ、URL の欄）。 */
  toolbar?: ReactNode | undefined;
  /** 中身の下に置く 1 行の帯（カーソルの位置、言語）。ready のときだけ出す。 */
  footer?: ReactNode | undefined;
  state?: ToolPaneState | undefined;
  /** 真のときは、loading と error の知らせを中身の領域の中央に置く。省くと、読み込み中は左上、エラーは上端の左右中央に置く。 */
  isStatusCentered?: boolean | undefined;
  /**
   * code はペインの面と等幅の文字で中身を描く。エディタと端末のエンジンを置く領域に使う。
   * sidebar は面を `surface-pane-side` で塗り、隣のペインと塗りで分ける。PC の配置のファイルの一覧に使う。
   */
  surface?: "plain" | "code" | "sidebar" | undefined;
  /** 中身の領域に付ける `data-testid`。空、読み込み中、エラーの知らせも、この領域に出す。 */
  bodyTestId?: string | undefined;
  /** 中身の領域に付ける構成要素の目印。 */
  bodyMark?: ElementMark | undefined;
  children?: ReactNode | undefined;
};

/**
 * コードを動かす画面の 1 つの領域。操作と中身を、角を丸めない面に縦に積む。題は読み上げだけに残し、見出しの帯を出さない。隣のペインとは間を空けず、仕切りの罫で分ける（packages/ui/design/components.md）。
 * 中身の空、読み込み中、エラーの状態を、どの領域でも同じ形で出す。
 * 文字と帯は、コードを動かす画面の密度にする（操作の行 28px、下の帯 24px と 12px。apps/playground/adr/dense-text-and-targets.md）。
 * ToolPane は高さを指定しない。中身だけをスクロールさせるときは、親を高さの決まった縦方向の flex か grid にする。
 * スクロールさせる要素は、中身として渡す側が `min-height: 0`、`flex: 1`、`overflow-y: auto` を指定して用意する。
 * フォーカスできるスクロールさせる要素は、`data-focus-ring="frame"` を付けた要素の直下に 1 つだけ置く（packages/ui/adr/inset-focus-ring.md）。
 * エラーの知らせは、領域が低いと欠けるので、知らせの中を縦に送れるようにする。
 */
export function ToolPane({
  title,
  actions,
  toolbar,
  footer,
  state = { kind: "ready" },
  isStatusCentered = false,
  surface = "plain",
  bodyTestId,
  bodyMark,
  children,
}: ToolPaneProps) {
  const titleId = useId();
  // 条件で出す操作は false か null で渡るので、描くものが無いときは操作の行を出さない
  const hasActions =
    actions !== undefined && actions !== null && actions !== false && state.kind !== "pending";
  const noticeClass = clsx(styles["notice"], isStatusCentered && styles["noticeCentered"]);
  return (
    <section
      aria-labelledby={titleId}
      className={clsx(styles["root"], surface === "sidebar" && styles["rootSidebar"])}
    >
      <h2 className={styles["srOnly"]} id={titleId}>
        {title}
      </h2>
      {hasActions && <div className={styles["actions"]}>{actions}</div>}
      {state.kind !== "pending" && toolbar}
      <div
        className={clsx(
          styles["body"],
          surface === "code" && state.kind === "ready" && styles["bodyCode"],
          surface === "sidebar" && styles["bodySidebar"],
        )}
        data-focus-ring={state.kind === "error" ? "frame" : undefined}
        data-testid={bodyTestId}
        {...bodyMark}
      >
        {state.kind === "ready" && children}
        {state.kind === "pending" && state.content}
        {state.kind === "empty" && <p className={styles["empty"]}>{state.message}</p>}
        {state.kind === "loading" && (
          <div className={noticeClass}>
            <Loading density="compact" label={state.label} />
          </div>
        )}
        {state.kind === "error" && (
          <section
            aria-label={`${title}の知らせ`}
            className={noticeClass}
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- 縦に送る領域は、キーボードで送れるよう tabIndex={0} を付ける (WCAG 2.1.1)
            tabIndex={0}
          >
            <Notice density="compact" isAlert title={state.title} tone="danger">
              {state.message}
            </Notice>
          </section>
        )}
      </div>
      {state.kind === "ready" && footer !== undefined && (
        <div className={styles["footer"]}>{footer}</div>
      )}
    </section>
  );
}
