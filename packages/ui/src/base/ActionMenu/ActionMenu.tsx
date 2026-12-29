import { clsx } from "clsx";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

import type { ElementMark } from "../element-mark";
import styles from "./ActionMenu.module.css";

/** メニューの項目。isDanger の項目はデータを失う操作で、赤くし、最後に置く。 */
export type ActionMenuItem = {
  id: string;
  label: string;
  onSelect: () => void;
  isDanger?: boolean;
  /** true のときは押せない。選んでもメニューを閉じない。 */
  isDisabled?: boolean;
  /** 項目の `data-testid`。 */
  testId?: string;
  /** 項目の構成要素の目印。 */
  mark?: ElementMark | undefined;
  /** 渡すと、項目を選ぶ項目（`menuitemradio`）にし、true の項目に印を付ける。今のものを 1 つだけ選ぶメニューに使う。 */
  isChecked?: boolean;
};

/** ボタンで開く操作のメニューの props。開閉の状態は ActionMenu が持ち、呼ぶ側からは開閉できない。 */
export type ActionMenuProps = {
  /** メニューの読み上げる名前。buttonText が無いときは、開くボタンの名前にも使う。 */
  label: string;
  /** 渡すと、開くボタンを「…」でなく、この文字と下向きの矢印にする。ボタンの名前はこの文字になる。 */
  buttonText?: string;
  /** 渡すと、開くボタンの「…」をこの印にする。`aria-hidden` の SVG を渡す。buttonText を渡すときは使わない。 */
  icon?: ReactNode;
  /** メニューをボタンのどちらの端にそろえて開くか。帯の左に置くボタンは start にする。 */
  align?: "start" | "end";
  items: readonly ActionMenuItem[];
  /** compact はボタンと項目を 28px の高さ、項目の文字を 13px にする。触る端末（pointer: coarse）では、ボタンの見た目を 32px、押せる領域を 44px にし、項目を 44px にする（apps/playground/adr/dense-text-and-targets.md）。コードを動かす画面の帯に置くメニューに使う（apps/playground/adr/dense-text-and-targets.md）。 */
  density?: "default" | "compact";
  /** 開くボタンの `data-testid`。 */
  testId?: string;
  /** 開くボタンの構成要素の目印。 */
  mark?: ElementMark | undefined;
};

/**
 * 「…」のボタンと、押すとボタンの下に開くメニュー。WAI-ARIA APG のメニューボタンのキーボードの操作に従う。
 * 開くと最初の項目へフォーカスを移し、上下の矢印のキーで項目の間を移る。Home と End で端へ移る。
 * 項目を選ぶか、Esc のキーを押すか、メニューの外を押すと閉じる。項目を選んだときと Esc のキーでは、フォーカスをボタンに戻す。
 *
 * @param props - 開くボタンの名前と、メニューに並べる項目
 * @returns 開くボタンと、開いている間だけメニューを持つ `<span>` 要素
 * @example
 * ```tsx
 * <ActionMenu label="ファイルの操作" items={[{ id: "rename", label: "名前を変える", onSelect: rename }]} />
 * ```
 */
export function ActionMenu({
  label,
  buttonText,
  icon,
  align = "end",
  items,
  density = "default",
  testId,
  mark,
}: ActionMenuProps) {
  const hasText = buttonText !== undefined;
  const hasChecks = items.some((item) => item.isChecked !== undefined);
  const isCompact = density === "compact";
  const menuId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<HTMLButtonElement[]>([]);
  const focusedIdRef = useRef<string>(undefined);
  const [isOpen, setOpen] = useState(false);
  const ordered = [...items.filter((i) => !i.isDanger), ...items.filter((i) => i.isDanger)];

  useEffect(() => {
    if (isOpen) itemRefs.current[0]?.focus();
  }, [isOpen]);

  // constraint: フォーカスのある項目が消えると body へ移り、Escape キーが届かない。要素が消えるときの focusout はブラウザで揃わないので、id で調べる
  useEffect(() => {
    const id = focusedIdRef.current;
    if (!isOpen || id === undefined || items.some((item) => item.id === id)) return;
    setOpen(false);
    buttonRef.current?.focus();
  }, [isOpen, items]);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const { target } = event;
      if (!(target instanceof Node && rootRef.current?.contains(target))) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [isOpen]);

  const closeAndFocusButton = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = itemRefs.current.findIndex((item) => item === document.activeElement);
    const focusAt = (index: number) =>
      itemRefs.current[(index + ordered.length) % ordered.length]?.focus();
    const keys: Record<string, () => void> = {
      ArrowDown: () => focusAt(current + 1),
      ArrowUp: () => focusAt(current - 1),
      Home: () => focusAt(0),
      End: () => focusAt(ordered.length - 1),
      Escape: closeAndFocusButton,
      Tab: () => setOpen(false),
    };
    const action = keys[event.key];
    if (!action) return;
    if (event.key !== "Tab") event.preventDefault();
    action();
  };

  return (
    // constraint: 文字のボタンは帯の中で縮んで省略するので root に min-w-0 を付ける。overflow を隠すとメニューが切れるので、省略は文字の span で行う
    <span className={clsx(styles["root"], hasText && styles["rootText"])} ref={rootRef}>
      <button
        aria-controls={isOpen ? menuId : undefined}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label={hasText ? undefined : label}
        data-testid={testId}
        {...mark}
        className={clsx(
          styles["trigger"],
          hasText ? styles["triggerText"] : styles["triggerIcon"],
          isCompact && styles["triggerCompact"],
        )}
        // constraint: compact はペインの帯に置き、帯の縁と隣の要素で外側の輪が欠けるので、輪を内側に引く（packages/ui/adr/inset-focus-ring.md）
        data-focus-ring={isCompact ? "inset" : "outer"}
        onClick={() => setOpen(!isOpen)}
        ref={buttonRef}
        type="button"
      >
        {hasText ? (
          <>
            <span className={styles["text"]}>{buttonText}</span>
            <svg
              aria-hidden="true"
              className={styles["icon"]}
              height="16"
              viewBox="0 0 16 16"
              width="16"
            >
              <path
                d="M4 6l4 4 4-4"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.5"
              />
            </svg>
          </>
        ) : (
          (icon ?? (
            <svg aria-hidden="true" height="20" viewBox="0 0 20 20" width="20">
              <circle cx="4" cy="10" fill="currentColor" r="1.6" />
              <circle cx="10" cy="10" fill="currentColor" r="1.6" />
              <circle cx="16" cy="10" fill="currentColor" r="1.6" />
            </svg>
          ))
        )}
      </button>
      {isOpen && (
        <div
          aria-label={label}
          className={clsx(
            styles["menu"],
            align === "start" ? styles["alignStart"] : styles["alignEnd"],
            isCompact && styles["menuCompact"],
          )}
          id={menuId}
          onKeyDown={handleMenuKeyDown}
          role="menu"
          tabIndex={-1}
        >
          {ordered.map((item, index) => (
            <button
              aria-checked={item.isChecked === undefined ? undefined : item.isChecked}
              aria-disabled={item.isDisabled || undefined}
              className={clsx(
                styles["item"],
                hasChecks && styles["itemChecks"],
                !item.isDisabled && item.isDanger && styles["itemDanger"],
                item.isDanger && index > 0 && styles["itemSeparated"],
              )}
              data-focus-ring="outer"
              data-testid={item.testId}
              {...item.mark}
              key={item.id}
              onClick={() => {
                if (item.isDisabled) return;
                item.onSelect();
                closeAndFocusButton();
              }}
              onFocus={() => {
                focusedIdRef.current = item.id;
              }}
              ref={(node) => {
                if (node) itemRefs.current[index] = node;
              }}
              role={item.isChecked === undefined ? "menuitem" : "menuitemradio"}
              tabIndex={-1}
              type="button"
            >
              {hasChecks && (
                <svg
                  aria-hidden="true"
                  className={styles["icon"]}
                  height="16"
                  viewBox="0 0 16 16"
                  width="16"
                >
                  {item.isChecked && (
                    <path
                      d="M3.5 8.5l3 3 6-7"
                      fill="none"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.75"
                    />
                  )}
                </svg>
              )}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
