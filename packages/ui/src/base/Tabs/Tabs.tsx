import { clsx } from "clsx";
import {
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
} from "react";

import type { ElementMark } from "../element-mark";
import { revealInStrip } from "./reveal-in-strip";
import styles from "./Tabs.module.css";
import { type PressWatch, watchPress } from "./watch-press";

/** タブの 1 つ。closable のタブには閉じるボタンを付ける。 */
export type TabItem = {
  id: string;
  label: string;
  content: ReactNode;
  closable?: boolean;
  /** ラベルの左に描く印。`aria-hidden` にする。 */
  icon?: ReactNode;
};

/** タブの並びとパネルの props。選んでいるタブは呼ぶ側が持つ。 */
export type TabsProps = {
  /** タブの並びの読み上げる名前。 */
  label: string;
  items: readonly TabItem[];
  selectedId: string;
  onSelect: (id: string) => void;
  /** 閉じるボタンか、選んだタブで Delete のキーを押したときに呼ぶ。 */
  onClose?: ((id: string) => void) | undefined;
  /**
   * パネルの形。`padded` は 16px の余白を取り、パネル自身を Tab のキーの順に入れる。
   * `flush` は余白とフォーカスを持たず、中身が自分でフォーカスを受けるときに使う（エディタのエンジン）。
   */
  panel?: "padded" | "flush" | undefined;
  /**
   * compact は、タブを 32px の高さと 13px の文字、閉じるボタンを 28px、選んだタブの筆の線を 3px にする。触る端末（pointer: coarse）では、タブを 44px にし、閉じるボタンの見た目を 32px、押せる領域を 44px にする（apps/playground/adr/dense-text-and-targets.md）。
   * コードを動かす画面のエディタのタブに使う（apps/playground/adr/dense-text-and-targets.md）。
   */
  density?: "default" | "compact" | undefined;
  /** code は、タブの文字を等幅の標準の太さにする。ファイルの名前を出すエディタのタブに使う。 */
  labelFont?: "default" | "code" | undefined;
  /** タブの並びの左に置く操作（ファイルの一覧を開くボタン）。並びを横に送っても、左に残す。タブの並びの外に置くので、Tab のキーの順はタブの前になる。 */
  start?: ReactNode | undefined;
  /** タブの並びの右に置く操作（ヘルプのボタン、端末を足すボタン）。並びを横に送っても、右に残す。タブの並びの外に置くので、Tab のキーの順はタブの後になる。 */
  end?: ReactNode | undefined;
  /** true のときは、タブの並びと左右の操作を隠し、パネルだけを出す。パネルは作り直さない。 */
  hideBar?: boolean | undefined;
  /** subtle は、タブの帯を `surface-pane-subtle` で塗り、選んだタブだけをペインの面にする。コードを動かす画面の compact のタブに使う（packages/ui/design/components.md）。 */
  band?: "plain" | "subtle" | undefined;
  /** タブの並び（`tablist`）に付ける `data-testid`。 */
  testId?: string | undefined;
  /** タブの並び（`tablist`）に付ける構成要素の目印。 */
  mark?: ElementMark | undefined;
  /** 値が変わると、選んだタブが並びの外に隠れているときに見える位置へ送る。選んでいるタブを変えずに、同じタブを示し直すときに変える。 */
  revealKey?: number | undefined;
  /** true のときは、どのタブも選択中と示さず、読み上げにも伝えない。パネルを畳む間に使う。`selectedId` のタブは、Tab のキーが止まる位置に残す。 */
  hideSelection?: boolean | undefined;
  /** bottom は、タブの並び（`tablist`）に `data-toast-avoid="bottom"` を付け、画面の下の面のタブの列を Toast に避けさせる。 */
  toastAvoid?: "bottom" | undefined;
};

/**
 * タブと、選んだタブのパネル。WAI-ARIA APG のタブのキーボードの操作に従う。
 * 左右の矢印のキーで隣のタブへ移って選び、Home と End で端へ移る。Tab のキーはパネルへ移る。
 * 選んだタブが並びの外に隠れるときは、並びだけを横に送って見える位置にする。利用者が並びを送った後は、選ぶタブか `revealKey` が変わるまで送り直さない。ただし、並びの幅かタブの文が変わって、選んだタブに合わせた位置と利用者が送った位置がどちらも送れる範囲の端に収まったとき（全てのタブが並びに収まったときを含む）は、選んだタブが見える位置へ合わせ直す。並びがいったん隠れて、再び見えたときも合わせ直す。
 * 並びを押してから `click` が終わるまでは、並びを送らない。押し終わった後に、その時に選んでいるタブへ合わせる。
 * エディタのファイルのタブのために、閉じるボタンを足している。DADS のタブに無い要素である（packages/ui/design/components.md の「Tabs」）。
 * 閉じるボタンはマウスで押すためのもので、タブの隣に置き、読み上げと Tab のキーの順から外す。タブの並びの中にタブ以外の操作を置けないためである。
 * 選んでいないタブの閉じるボタンをマウスで押しても、フォーカスは動かない。
 * 閉じられるタブは、マウスの中ボタンでも閉じる。
 * キーボードと読み上げでは、選んだタブで Delete のキーを押して閉じる。閉じられるタブは `aria-keyshortcuts` でこのキーを示す。
 *
 * @param props - タブの項目、選んでいるタブと、その操作
 * @returns タブの並びと、選んだタブのパネルを持つ `<div>` 要素。items が空なら、パネルを描かない
 * @example
 * ```tsx
 * <Tabs label="表示" items={[{ id: "log", label: "ログ", content: log }]} selectedId={selected} onSelect={setSelected} />
 * ```
 */
export function Tabs({
  label,
  items,
  selectedId,
  onSelect,
  onClose,
  panel = "padded",
  density = "default",
  labelFont = "default",
  start,
  end,
  band = "plain",
  hideBar = false,
  testId,
  mark,
  revealKey,
  hideSelection = false,
  toastAvoid,
}: TabsProps) {
  const isCompact = density === "compact";
  const baseId = useId();
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());
  const selected = items.find((item) => item.id === selectedId) ?? items[0];

  // constraint: 条件で出す操作は false か null で渡るので、描くものが無いときは包みを作らない
  const hasEnd = end !== undefined && end !== null && end !== false;
  const hasStart = start !== undefined && start !== null && start !== false;
  const hasBar = hasStart || hasEnd;

  const listRef = useRef<HTMLDivElement>(null);
  /** 最後に合わせた選択と、その時の並びの横の位置。 */
  const settled = useRef<{ key: string; left: number } | null>(null);
  const press = useRef<PressWatch | null>(null);
  const revealId = JSON.stringify([selected?.id, revealKey]);
  const selectedTabId = selected?.id;
  const follow = useCallback(() => {
    const list = listRef.current;
    const tab = tabRefs.current.get(selectedTabId ?? "")?.parentElement;
    // constraint: 隠れている並びは幅が 0 で、位置も失うので、見えた時に合わせ直す
    if (!list?.clientWidth || !tab) {
      settled.current = null;
      return;
    }
    const last = settled.current;
    if (last?.key === revealId) {
      // constraint: 送れる範囲が縮むと、ブラウザが位置を範囲の中に収めるので、手で送ったと扱わない
      const left = Math.min(Math.max(last.left, 0), list.scrollWidth - list.clientWidth);
      // limit: scrollWidth と clientWidth は整数に丸まるので、差が 1 までは同じ位置とする
      if (Math.abs(list.scrollLeft - left) > 1) return;
      last.left = list.scrollLeft;
    }
    if (press.current?.isPressing()) return;
    revealInStrip(list, tab);
    settled.current = { key: revealId, left: list.scrollLeft };
  }, [revealId, selectedTabId]);

  // constraint: タブの文が変わると幅が変わるので、描くたびに合わせる
  useLayoutEffect(follow);

  const followLatest = useRef(follow);
  useLayoutEffect(() => {
    followLatest.current = follow;
  });
  useEffect(() => {
    const list = listRef.current;
    const observer =
      list && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => followLatest.current())
        : undefined;
    if (list) {
      observer?.observe(list);
      press.current = watchPress(list, () => followLatest.current());
    }
    return () => {
      observer?.disconnect();
      press.current?.stop();
      press.current = null;
      // constraint: Activity で隠すと横の位置が失われるので、見せ直した時に合わせ直す
      settled.current = null;
    };
  }, [hasBar]);

  const moveTo = (index: number) => {
    const item = items[(index + items.length) % items.length];
    if (!item) return;
    onSelect(item.id);
    tabRefs.current.get(item.id)?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number, item: TabItem) => {
    const keys: Record<string, () => void> = {
      ArrowRight: () => moveTo(index + 1),
      ArrowLeft: () => moveTo(index - 1),
      Home: () => moveTo(0),
      End: () => moveTo(items.length - 1),
      Delete: () => {
        if (item.closable) onClose?.(item.id);
      },
    };
    const action = keys[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };

  const bordered = clsx(styles["bordered"], isCompact && styles["borderedCompact"]);
  const bandColor = band === "subtle" && styles["bandSubtle"];
  const tabList = (
    <div
      aria-label={label}
      className={clsx(styles["list"], hasBar ? styles["listWithEnd"] : [bordered, bandColor])}
      data-testid={testId}
      data-toast-avoid={toastAvoid}
      {...mark}
      hidden={hideBar}
      ref={listRef}
      role="tablist"
    >
      {items.map((item, index) => {
        const isCurrent = item.id === selected?.id;
        const isSelected = isCurrent && !hideSelection;
        return (
          <div
            className={clsx(
              styles["tab"],
              band === "subtle" && isSelected && styles["tabSelectedSubtle"],
            )}
            key={item.id}
          >
            {isSelected && (
              <span
                aria-hidden="true"
                className={clsx(styles["indicator"], isCompact && styles["indicatorCompact"])}
              />
            )}
            <button
              aria-controls={`${baseId}-panel-${item.id}`}
              aria-keyshortcuts={item.closable ? "Delete" : undefined}
              aria-selected={isSelected}
              className={clsx(
                styles["trigger"],
                isCompact && styles["triggerCompact"],
                labelFont === "code" && styles["triggerCode"],
              )}
              data-focus-ring={isCompact ? "inset" : "outer"}
              id={`${baseId}-tab-${item.id}`}
              onAuxClick={(event) => {
                if (event.button !== 1 || !item.closable) return;
                event.preventDefault();
                onClose?.(item.id);
              }}
              onClick={() => onSelect(item.id)}
              // 中ボタンの押下で始まる自動スクロールを止める
              onMouseDown={(event) => {
                if (event.button === 1 && item.closable) event.preventDefault();
              }}
              onKeyDown={(event) => handleKeyDown(event, index, item)}
              ref={(node) => {
                if (node) tabRefs.current.set(item.id, node);
                else tabRefs.current.delete(item.id);
              }}
              role="tab"
              tabIndex={isCurrent ? 0 : -1}
              type="button"
            >
              {item.icon}
              {item.label}
            </button>
            {item.closable && (
              <button
                aria-hidden="true"
                aria-label={`${item.label} を閉じる`}
                className={clsx(styles["close"], isCompact && styles["closeCompact"])}
                data-focus-ring={isCompact ? "inset" : "outer"}
                onClick={() => onClose?.(item.id)}
                // constraint: 閉じるボタンは閉じると消えるので、選んでいないタブを閉じるときは、押下でフォーカスを受けると入力先（エディタ）が失われる
                onMouseDown={(event) => {
                  if (event.button === 0 && !isCurrent) event.preventDefault();
                }}
                tabIndex={-1}
                type="button"
              >
                <svg aria-hidden="true" height="16" viewBox="0 0 16 16" width="16">
                  <path
                    d="M4 4l8 8M12 4l-8 8"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>
              </button>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className={clsx(styles["root"], panel === "flush" && styles["rootFlush"])}>
      {!hasBar ? (
        tabList
      ) : (
        // 右の操作は、タブの並びと一緒に横に送らない。罫は並びと操作の下に通して引く
        <div className={clsx(styles["bar"], bordered, bandColor)} hidden={hideBar}>
          {hasStart && <div className={styles["start"]}>{start}</div>}
          {tabList}
          {hasEnd && <div className={styles["end"]}>{end}</div>}
        </div>
      )}
      {/* パネルに key を付けない。どのタブにも同じ中身を渡す呼び出し側（apps/playground の BottomTabs）が、タブを替えても中身の状態を残せるようにするためである */}
      {selected && (
        <div
          aria-labelledby={`${baseId}-tab-${selected.id}`}
          className={panel === "padded" ? styles["panelPadded"] : styles["panelFlush"]}
          data-focus-ring={panel === "padded" ? "outer" : undefined}
          id={`${baseId}-panel-${selected.id}`}
          role="tabpanel"
          tabIndex={panel === "padded" ? 0 : undefined}
        >
          {selected.content}
        </div>
      )}
    </div>
  );
}
