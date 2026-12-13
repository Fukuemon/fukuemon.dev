import { clsx } from "clsx";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";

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
  /** 渡すと、項目を選ぶ項目（`menuitemradio`）にし、true の項目に印を付ける。今のものを 1 つだけ選ぶメニューに使う。 */
  isChecked?: boolean;
};

export type ActionMenuProps = {
  /** メニューの読み上げる名前。buttonText が無いときは、開くボタンの名前にも使う。 */
  label: string;
  /** 渡すと、開くボタンを「…」でなく、この文字と下向きの矢印にする。ボタンの名前はこの文字になる。 */
  buttonText?: string;
  /** メニューをボタンのどちらの端にそろえて開くか。帯の左に置くボタンは start にする。 */
  align?: "start" | "end";
  items: readonly ActionMenuItem[];
  /** compact はボタンと項目を 28px の高さ、項目の文字を 13px にする。触る端末（pointer: coarse）では、ボタンの見た目を 32px、押せる領域を 44px にし、項目を 44px にする（apps/playground/adr/0009-dense-text-and-targets.md）。コードを動かす画面の帯に置くメニューに使う（apps/playground/adr/0009-dense-text-and-targets.md）。 */
  density?: "default" | "compact";
  /** 開くボタンの `data-testid`。 */
  testId?: string;
};

/**
 * 「…」のボタンと、押すとボタンの下に開くメニュー。WAI-ARIA APG のメニューボタンのキーボードの操作に従う。
 * 開くと最初の項目へフォーカスを移し、上下の矢印のキーで項目の間を移る。Home と End で端へ移る。
 * 項目を選ぶか、Esc のキーを押すか、メニューの外を押すと閉じる。項目を選んだときと Esc のキーでは、フォーカスをボタンに戻す。
 */
export function ActionMenu({
  label,
  buttonText,
  align = "end",
  items,
  density = "default",
  testId,
}: ActionMenuProps) {
  const hasText = buttonText !== undefined;
  const hasChecks = items.some((item) => item.isChecked !== undefined);
  const isCompact = density === "compact";
  const menuId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<HTMLButtonElement[]>([]);
  const [isOpen, setOpen] = useState(false);
  const ordered = [...items.filter((i) => !i.isDanger), ...items.filter((i) => i.isDanger)];

  useEffect(() => {
    if (isOpen) itemRefs.current[0]?.focus();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [isOpen]);

  const closeAndFocusButton = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = itemRefs.current.indexOf(document.activeElement as HTMLButtonElement);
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
    <span className={clsx("relative inline-flex", hasText && "min-w-0")} ref={rootRef}>
      <button
        aria-controls={isOpen ? menuId : undefined}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label={hasText ? undefined : label}
        data-testid={testId}
        className={clsx(
          // constraint: compact はペインの帯に置き、帯の縁と隣の要素で外側の輪が欠けるので、輪を内側に引く（packages/ui/adr/0007-inset-focus-ring.md）
          "cursor-pointer text-text",
          hasText ? "inline-flex min-w-0 items-center gap-1" : "inline-grid place-items-center",
          isCompact
            ? "relative rounded-control-compact hover:bg-pane-hover focus-visible:focus-ring-inset pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5"
            : "rounded-control hover:bg-surface-subtle focus-visible:focus-ring",
          isCompact &&
            (hasText
              ? "h-7 px-2 text-body-compact pointer-coarse:h-8"
              : "size-7 pointer-coarse:size-8"),
          !isCompact && (hasText ? "min-h-11 px-3 text-body-dense" : "size-11"),
        )}
        onClick={() => setOpen(!isOpen)}
        ref={buttonRef}
        type="button"
      >
        {hasText ? (
          <>
            <span className="truncate">{buttonText}</span>
            <svg aria-hidden="true" className="shrink-0" height="16" viewBox="0 0 16 16" width="16">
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
          <svg aria-hidden="true" height="20" viewBox="0 0 20 20" width="20">
            <circle cx="4" cy="10" fill="currentColor" r="1.6" />
            <circle cx="10" cy="10" fill="currentColor" r="1.6" />
            <circle cx="16" cy="10" fill="currentColor" r="1.6" />
          </svg>
        )}
      </button>
      {isOpen && (
        <div
          aria-label={label}
          className={clsx(
            // constraint: 幅を root の幅に縛らず、項目の文字を折り返さない幅にする。root は文字のボタンの幅しかない
            "absolute top-full z-10 mt-1 flex w-max min-w-48 animate-fade-in flex-col rounded-control border border-border-field bg-surface-raised py-1 shadow-raised",
            align === "start" ? "left-0" : "right-0",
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
                hasChecks && "flex items-center gap-2",
                "cursor-pointer text-left aria-disabled:cursor-not-allowed aria-disabled:text-text-disabled not-aria-disabled:hover:bg-surface-raised-subtle focus-visible:focus-ring",
                isCompact
                  ? "min-h-7 px-3 text-body-compact pointer-coarse:min-h-11"
                  : "min-h-11 px-4 text-body-dense",
                !item.isDisabled && (item.isDanger ? "text-danger" : "text-text"),
                item.isDanger && index > 0 && "border-t border-border",
              )}
              data-testid={item.testId}
              key={item.id}
              onClick={() => {
                if (item.isDisabled) return;
                item.onSelect();
                closeAndFocusButton();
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
                  className="shrink-0"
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
