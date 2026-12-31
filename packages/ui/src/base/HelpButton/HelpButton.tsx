import { clsx } from "clsx";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

import type { ElementMark } from "../element-mark";
import { IconButton } from "../IconButton/IconButton";
import { Popover } from "../Popover/Popover";
import styles from "./HelpButton.module.css";
import { watchPanelFit } from "./panel-fit";

/** HelpButton の props。開閉の状態は HelpButton が持ち、呼ぶ側からは開閉できない。 */
export type HelpButtonProps = {
  /** ボタンの読み上げる名前。 */
  label?: string;
  /** 開いたときに出す説明。 */
  children: ReactNode;
  /** compact は押せる領域を 28×28px にし、触る端末では見た目を 32px、押せる領域を 44px にする。コードを動かす画面の帯に置くときに使う。 */
  density?: "default" | "compact";
  /** 説明を開く向き。下に余りが無い場所に置くときは top にする。向きは自動では変わらない。 */
  placement?: "bottom" | "top";
  /** ボタンと説明の `data-testid`。 */
  testIds?: { button: string; panel: string };
  /** ボタンと説明の構成要素の目印。 */
  marks?: { button?: ElementMark | undefined; panel?: ElementMark | undefined } | undefined;
};

/**
 * 「?」のボタンと、押すと開く説明。説明は、placement を渡さなければ下に開く。初めてのときだけ要る説明を、画面に常に出さずに置く（docs/screens/rules.md の「補足とヘルプ」）。
 * 説明は、開く向きの画面の余りと幅に収める。高さに入り切らないときは説明の中を縦に送り、その間だけ Tab キーで説明へ移れる。ピンチで拡大している間に開くと、高さは制限せず本来の高さにする。
 * 開いているときに押すか、説明の外を押すか、フォーカスがボタンと説明の外へ出ると閉じる。
 * フォーカスがボタンか説明の中にあるときに Escape キーを押すと、閉じてフォーカスをボタンに戻す。
 * 説明は読み上げの順でボタンの直後に置き、ボタンの `aria-expanded` で開閉を伝える。
 *
 * @param props - ボタンの名前と、開いたときの説明
 * @returns ボタンと、開いている間だけ説明を持つ `<div>` 要素
 * @example
 * ```tsx
 * <HelpButton label="操作の説明">Tab のキーで次の欄へ移ります。</HelpButton>
 * ```
 */
export function HelpButton({
  label = "ヘルプ",
  children,
  density = "default",
  placement = "bottom",
  testIds,
  marks,
}: HelpButtonProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [scrollable, setScrollable] = useState(false);
  useLayoutEffect(() => {
    const root = rootRef.current;
    const panel = panelRef.current;
    if (!isOpen || !root || !panel) return;
    return watchPanelFit(root, panel, placement, setScrollable);
  }, [isOpen, placement]);

  return (
    <Popover
      isOpen={isOpen}
      onOpenChange={setOpen}
      panelProps={{
        className: clsx(
          styles["panel"],
          density === "compact" && styles["compact"],
          placement === "top" && styles["top"],
        ),
        "data-focus-ring": density === "compact" ? "inset" : "outer",
        "data-testid": testIds?.panel,
        ...marks?.panel,
        // constraint: 中を送れるときは、キーボードで矢印キーを使って送れるように、Tab の順に入れる
        tabIndex: scrollable ? 0 : -1,
      }}
      panelRef={panelRef}
      rootRef={rootRef}
      renderTrigger={(trigger) => (
        <IconButton
          {...trigger}
          data-testid={testIds?.button}
          {...marks?.button}
          density={density}
          icon={
            <svg aria-hidden="true" height="20" viewBox="0 0 20 20" width="20">
              <circle
                cx="10"
                cy="10"
                fill="none"
                r="7.25"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <path
                d="M7.75 8a2.25 2.25 0 1 1 3.4 1.93c-.68.4-1.15.9-1.15 1.7V12"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <circle cx="10" cy="14.5" fill="currentColor" r="1" />
            </svg>
          }
          label={label}
        />
      )}
    >
      {children}
    </Popover>
  );
}
