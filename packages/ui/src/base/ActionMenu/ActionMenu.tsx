import { clsx } from "clsx";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

import type { ElementMark } from "../element-mark";
import styles from "./ActionMenu.module.css";

type ActionMenuItemBase = {
  id: string;
  label: string;
  /** 同じ `id` が続く項目を 1 つのまとまりにし、前のまとまりとの間に線を引く。`heading` はまとまりの上に出し、読み上げの名前にもする。 */
  group?: { id: string; heading?: string };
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

/** メニューの項目。isDanger の項目はデータを失う操作で、赤くし、最後に置く。`href` を渡した項目は、同じタブで移るリンクにする。 */
export type ActionMenuItem = ActionMenuItemBase &
  (
    | { onSelect: () => void; href?: never }
    | { href: string; onSelect?: never; isDisabled?: never; isChecked?: never }
  );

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
  /** large は `density` と関係なく、開くボタンを 44×44px（文字のボタンは高さ 44px）にし、触る端末で押せる領域を外へ広げない。項目の大きさは変えない。 */
  triggerSize?: "default" | "large";
  /** inherit は、文字の開くボタンの字の大きさと行の高さを、周りから引き継ぐ。buttonText が無いときは何も変えない。 */
  triggerFont?: "default" | "inherit";
  /** 渡すと、メニューの高さを CSS の値のこの上限に収め、超える分はメニューの中で送る。送る領域で欠けないように、項目のフォーカスの輪は内側に引く。 */
  maxBlockSize?: string | undefined;
  /** 開くボタンの `data-testid`。 */
  testId?: string;
  /** 開くボタンの構成要素の目印。 */
  mark?: ElementMark | undefined;
};

/** 並びを、同じまとまりが続く範囲に分ける。`index` は並び全体での位置。 */
function groupRuns(items: readonly ActionMenuItem[]) {
  const runs: {
    group: ActionMenuItem["group"];
    items: { item: ActionMenuItem; index: number }[];
  }[] = [];
  items.forEach((item, index) => {
    const last = runs.at(-1);
    if (last && last.group?.id === item.group?.id) last.items.push({ item, index });
    else runs.push({ group: item.group, items: [{ item, index }] });
  });
  return runs;
}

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
  triggerSize = "default",
  triggerFont = "default",
  maxBlockSize,
  testId,
  mark,
}: ActionMenuProps) {
  const hasText = buttonText !== undefined;
  const hasChecks = items.some((item) => item.isChecked !== undefined);
  const isCompact = density === "compact";
  const isScrollable = maxBlockSize !== undefined;
  const hasGroups = items.some((item) => item.group !== undefined);
  const menuId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<HTMLElement[]>([]);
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

  const renderItem = (item: ActionMenuItem, index: number) => {
    const shared = {
      className: clsx(
        styles["item"],
        hasChecks && styles["itemChecks"],
        item.href !== undefined && styles["itemLink"],
        !item.isDisabled && item.isDanger && styles["itemDanger"],
        item.isDanger && index > 0 && styles["separated"],
        item.isDanger && index > 0 && hasGroups && styles["separatedSpaced"],
      ),
      // constraint: 送る領域では外側の輪が左右で欠けるので、内側に引く（packages/ui/adr/inset-focus-ring.md）
      "data-focus-ring": isScrollable ? "inset" : "outer",
      "data-testid": item.testId,
      ...item.mark,
      onFocus: () => {
        focusedIdRef.current = item.id;
      },
      ref: (node: HTMLElement | null) => {
        if (node) itemRefs.current[index] = node;
      },
      tabIndex: -1,
    };
    const content = (
      <>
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
      </>
    );
    if (item.href !== undefined) {
      return (
        <a
          {...shared}
          href={item.href}
          key={item.id}
          // constraint: 押した処理の中で閉じると、移る前にリンクが DOM から消え、ブラウザが移らない
          onClick={() => setTimeout(closeAndFocusButton)}
          onKeyDown={(event) => {
            if (event.key !== " ") return;
            event.preventDefault();
            event.currentTarget.click();
          }}
          role="menuitem"
        >
          {content}
        </a>
      );
    }
    return (
      <button
        {...shared}
        aria-checked={item.isChecked === undefined ? undefined : item.isChecked}
        aria-disabled={item.isDisabled || undefined}
        key={item.id}
        onClick={() => {
          if (item.isDisabled) return;
          item.onSelect();
          closeAndFocusButton();
        }}
        role={item.isChecked === undefined ? "menuitem" : "menuitemradio"}
        type="button"
      >
        {content}
      </button>
    );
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
          triggerSize === "large" && styles["triggerLarge"],
          triggerFont === "inherit" && styles["triggerInheritFont"],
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
            isScrollable && styles["menuScrollable"],
          )}
          id={menuId}
          onKeyDown={handleMenuKeyDown}
          role="menu"
          style={{ maxBlockSize }}
          tabIndex={-1}
        >
          {/* constraint: まとまりの増減で項目が作り直されないように、まとまりの無い項目と fieldset を同じ配列の兄弟にする */}
          {groupRuns(ordered).flatMap((run) => {
            const buttons = run.items.map(({ item, index }) => renderItem(item, index));
            if (!run.group) return buttons;
            const { id, heading } = run.group;
            return (
              <fieldset
                aria-label={heading}
                className={clsx(
                  styles["group"],
                  run.items[0]?.index !== 0 && [styles["separated"], styles["separatedSpaced"]],
                )}
                key={`group-${id}`}
              >
                {heading !== undefined && (
                  <span aria-hidden="true" className={styles["heading"]}>
                    {hasChecks && <svg className={styles["icon"]} height="16" width="16" />}
                    {heading}
                  </span>
                )}
                {buttons}
              </fieldset>
            );
          })}
        </div>
      )}
    </span>
  );
}
