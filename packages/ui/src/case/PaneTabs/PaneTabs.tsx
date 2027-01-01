import { clsx } from "clsx";
import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from "react";

import type { ElementMark } from "../../base/element-mark";
import type { TabItem } from "../../base/Tabs/Tabs";
import styles from "./PaneTabs.module.css";
import { useBarRoom } from "./useBarRoom";

/** 切り替えるペインの 1 つ。ペインは閉じないので、`Tabs` のタブと違い閉じるボタンを持たず、印を必ず持つ。 */
export type PaneTabItem = Omit<TabItem, "closable" | "icon"> & {
  /** ラベルの上（`placement` が `top` のときは左）に描く 20px の印。`aria-hidden` にする。 */
  icon: ReactNode;
  /** `placement` が `none` のときのパネルの読み上げる名前。省くと `label`。 */
  regionLabel?: string | undefined;
};

/**
 * タブの並びの置き場。
 * `bottom` は縦の狭い配置の下の帯、`start` は高さの低い配置の左の縦の帯、`top` は記事に埋め込んだときの枠の上の帯である（apps/playground/adr/narrow-layout.md）。
 * `none` は帯を描かず、ペインを呼ぶ側が外から切り替える。
 */
export type PaneTabsPlacement = "bottom" | "start" | "top" | "none";

/** 狭い画面でペインを切り替えるタブの props。選んでいるペインは呼ぶ側が持つ。 */
export type PaneTabsProps = {
  /** タブの並びの読み上げる名前。 */
  label: string;
  items: readonly PaneTabItem[];
  selectedId: string;
  onSelect: (id: string) => void;
  placement: PaneTabsPlacement;
  /** タブの並びの先頭に置く操作（ファイルのドロワーを開くボタン）。タブの並びの外に置く。 */
  leading?: ReactNode;
  /** タブの並び（`tablist`）に付ける `data-testid`。 */
  testId?: string;
  /** タブの並び（`tablist`）に付ける、画面仕様書の構成要素の目印。 */
  mark?: ElementMark | undefined;
  /** 選んでいるペインの下に置く帯。置き場が下のときは、タブの並びの直上になる。ペインを切り替えても作り直さない。 */
  footer?: ReactNode;
};

/**
 * 狭い配置で、ペインを 1 つずつ切り替えて出すタブ。WAI-ARIA APG のタブのキーボードの操作に従う。
 * 端末とエディタの状態を保つため、選んでいないペインも描いたまま `hidden` で隠す。
 * 押せる領域は、どの置き場でも 44px 以上にする（TARGET-SIZE）。
 * タブの帯はペインと間を空けずに続け、境に罫を 1 本引く（apps/playground/adr/flush-panes.md）。
 * `bottom` の帯は面の下端に重ね、覆う高さを `--app-pane-tabs-bar-room` でペインに渡す。中身を送るペインは、この値を末尾の余白にする。
 *
 * @param props - タブの項目、選んでいるペインと、置き場
 * @returns タブの帯と、全てのペインのパネルを持つ `<div>` 要素
 * @example
 * ```tsx
 * <PaneTabs label="ペイン" items={[{ id: "editor", label: "エディタ", icon, content: editor }]} selectedId={pane} onSelect={setPane} placement="bottom" />
 * ```
 */
export function PaneTabs({
  label,
  items,
  selectedId,
  onSelect,
  placement,
  leading,
  testId,
  mark,
  footer,
}: PaneTabsProps) {
  const baseId = useId();
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());
  // constraint: 帯のある面の tabIndex は、呼ぶ側がフォーカスを移すときに付ける。ある間は持ち、帯の有無が替わっても消さない。消すとフォーカスが失われる
  const [focusedPane, setFocusedPane] = useState<string>();
  const selected = items.find((item) => item.id === selectedId) ?? items[0];
  const isVertical = placement === "start";
  const barRef = useBarRoom(placement === "bottom");
  // constraint: フォーカスのある面が隠れるか外れるときは、面の blur が届かないことがある。持ったままにすると、同じ面に戻ったときに帯があってもフォーカスを受ける
  if (focusedPane !== undefined && focusedPane !== selected?.id) setFocusedPane(undefined);

  const moveTo = (index: number) => {
    const item = items[(index + items.length) % items.length];
    if (!item) return;
    onSelect(item.id);
    tabRefs.current.get(item.id)?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = isVertical ? "ArrowDown" : "ArrowRight";
    const previous = isVertical ? "ArrowUp" : "ArrowLeft";
    const keys: Record<string, () => void> = {
      [next]: () => moveTo(index + 1),
      [previous]: () => moveTo(index - 1),
      Home: () => moveTo(0),
      End: () => moveTo(items.length - 1),
    };
    const action = keys[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };

  const tabList = (
    <div
      aria-label={label}
      aria-orientation={isVertical ? "vertical" : "horizontal"}
      className={clsx(
        styles["tabList"],
        isVertical && styles["tabListVertical"],
        placement === "top" && styles["tabListTop"],
      )}
      data-testid={testId}
      role="tablist"
      {...mark}
    >
      {items.map((item, index) => {
        const isSelected = item.id === selected?.id;
        return (
          <button
            aria-controls={`${baseId}-panel-${item.id}`}
            aria-selected={isSelected}
            className={clsx(
              styles["tab"],
              placement === "top" ? styles["tabTop"] : styles["tabSide"],
              placement === "bottom" && styles["tabBottom"],
            )}
            data-focus-ring="inset"
            id={`${baseId}-tab-${item.id}`}
            key={item.id}
            onClick={() => onSelect(item.id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            ref={(node) => {
              if (node) tabRefs.current.set(item.id, node);
              else tabRefs.current.delete(item.id);
            }}
            role="tab"
            tabIndex={isSelected ? 0 : -1}
            type="button"
          >
            {isSelected && (
              <span
                aria-hidden="true"
                className={clsx(
                  styles["indicator"],
                  placement === "bottom" && styles["indicatorBottom"],
                  placement === "top" && styles["indicatorTop"],
                  placement === "start" && styles["indicatorStart"],
                )}
              />
            )}
            <span aria-hidden="true" className={styles["icon"]}>
              {item.icon}
            </span>
            <span className={styles["label"]}>{item.label}</span>
          </button>
        );
      })}
    </div>
  );

  const hasBar = placement !== "none";
  const bar = hasBar && (
    <div
      className={clsx(
        styles["bar"],
        placement === "bottom" && styles["barBottom"],
        placement === "start" && styles["barStart"],
        placement === "top" && styles["barTop"],
      )}
      data-toast-avoid={placement === "bottom" ? "bottom" : placement === "top" ? "top" : undefined}
      ref={barRef}
    >
      {leading !== undefined && (
        <div className={clsx(styles["leading"], placement === "start" && styles["leadingStart"])}>
          {leading}
        </div>
      )}
      {placement === "bottom" ? <div className={styles["scroller"]}>{tabList}</div> : tabList}
    </div>
  );

  return (
    <div
      className={clsx(
        styles["root"],
        placement === "bottom" && styles["placeBottom"],
        placement === "top" && styles["placeTop"],
        placement === "start" && styles["placeStart"],
      )}
    >
      {bar}
      <div className={styles["body"]}>
        {/* constraint: 帯が無い枠はパネルが枠の端まで広がり、パネルの外側の輪の左右が枠の外に出る */}
        <div
          className={styles["panels"]}
          data-focus-ring={hasBar && focusedPane === undefined ? undefined : "frame"}
        >
          {items.map((item) => (
            <div
              aria-label={hasBar ? undefined : (item.regionLabel ?? item.label)}
              aria-labelledby={hasBar ? `${baseId}-tab-${item.id}` : undefined}
              className={styles["panel"]}
              data-pane={item.id}
              hidden={item.id !== selected?.id}
              id={`${baseId}-panel-${item.id}`}
              key={item.id}
              role={hasBar ? "tabpanel" : "region"}
              onBlur={({ currentTarget, target }) => {
                // constraint: 画面が非アクティブになったための blur では activeElement が面のままになる
                if (target === currentTarget && document.activeElement !== currentTarget)
                  setFocusedPane(undefined);
              }}
              onFocus={({ currentTarget, target }) => {
                if (target === currentTarget) setFocusedPane(item.id);
              }}
              tabIndex={hasBar && focusedPane !== item.id ? undefined : -1}
            >
              {item.content}
            </div>
          ))}
        </div>
        {footer}
      </div>
    </div>
  );
}
