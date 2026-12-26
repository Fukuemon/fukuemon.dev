import type { AnchoredStatusTone } from "@fukuemon/ui";
import {
  type FocusEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { StateBadge } from "./StateBadge";
import styles from "./StateBadgeGroup.module.css";

/** 状態のバッジ 1 件のデータ。個別表示とまとめたバッジの詳細の両方で使う。 */
export type StateBadgeItem = {
  /** `data-testid` の末尾（`playground-code-badge-<name>` と `playground-code-detail-<name>`）に使う名前。 */
  name: string;
  tone: AnchoredStatusTone;
  label: string;
  title: string;
  children: ReactNode;
};

/** 状態バッジを 1 つにまとめ始める最小の件数。 */
export const MIN_SUMMARY_COUNT = 2;

/**
 * 展開時の合計幅と空き幅から、まとめたバッジへ折りたたむかを判定する。
 * 空き幅が undefined（測れない環境）のときは展開し、0 以下のときは折りたたむ。
 */
export const shouldCollapseForAvailableWidth = (
  expandedWidth: number,
  availableWidth: number | undefined,
): boolean => availableWidth !== undefined && expandedWidth > availableWidth;

const TONE_RANK: Record<AnchoredStatusTone, number> = {
  success: 0,
  info: 1,
  warning: 2,
  danger: 3,
};

/** 複数の状態の中で最も重い tone（danger > warning > info > success）を返す。 */
export const summaryBadgeTone = (items: readonly StateBadgeItem[]): AnchoredStatusTone => {
  let tone: AnchoredStatusTone = "info";
  let rank = -1;
  for (const item of items) {
    const next = TONE_RANK[item.tone];
    if (next > rank) {
      rank = next;
      tone = item.tone;
    }
  }
  return tone;
};

/** まとめたバッジのラベルと詳細の題を返す。失敗を含むときは失敗の文字を入れ、色だけで伝えない。 */
export const summaryBadgeLabel = (tone: AnchoredStatusTone, count: number): string => {
  switch (tone) {
    case "danger":
      return `失敗など ${count} 件`;
    case "warning":
      return `注意 ${count} 件`;
    case "info":
    case "success":
      return `知らせ ${count} 件`;
  }
};

/** バッジ 1 件の名称とラベルから幅キャッシュのキーを作る。 */
export const badgeItemKey = (item: Pick<StateBadgeItem, "name" | "label">): string =>
  `${item.name}\u0001${item.label}`;

const ITEM_KEY_SEPARATOR = "\u0000";

/** 展開したバッジ群から測れた各バッジの幅と間の余白。 */
export type MeasuredBadges = {
  total: number;
  widths: Map<string, number>;
  gap: number;
};

/** 展開したバッジ群の各バッジの幅と合計幅（間の余白を含む）を測る。測れない環境では undefined を返す。 */
export const measureExpandedBadges = (
  group: HTMLElement,
  itemKeys: readonly string[],
): MeasuredBadges | undefined => {
  const children = [...group.children];
  if (children.length === 0 || children.length !== itemKeys.length) return undefined;
  const widths = new Map<string, number>();
  let total = 0;
  for (let index = 0; index < children.length; index += 1) {
    const child = children[index];
    const key = itemKeys[index];
    if (child === undefined || key === undefined) return undefined;
    const width = child.getBoundingClientRect().width;
    if (width <= 0) return undefined;
    widths.set(key, width);
    total += width;
  }
  const gap = Number.parseFloat(getComputedStyle(group).columnGap) || 0;
  return { total: Math.ceil(total + gap * (children.length - 1)), widths, gap };
};

/** 控えた各バッジの幅から展開時の合計幅を見積もる。知らない幅が 1 つでもあれば undefined を返す。 */
export const estimateBadgesWidth = (
  itemKeys: readonly string[],
  widths: ReadonlyMap<string, number>,
  gap: number,
): number | undefined => {
  if (itemKeys.length === 0) return 0;
  let total = 0;
  for (const key of itemKeys) {
    const width = widths.get(key);
    if (width === undefined || width <= 0) return undefined;
    total += width;
  }
  return Math.ceil(total + gap * (itemKeys.length - 1));
};

/** 要素の中に開いている状態バッジの詳細があるかを返す。 */
export const isBadgeDetailOpen = (container: HTMLElement | null): boolean =>
  container !== null && container.querySelector('button[aria-expanded="true"]') !== null;

/** バッジの文字の大きさ・書体の変化を見分けるための署名を返す。 */
export const badgeMetricsSignature = (container: HTMLElement): string => {
  const sample = container.querySelector("button") ?? container;
  const style = getComputedStyle(sample);
  const rootFontSize = getComputedStyle(document.documentElement).fontSize;
  return `${rootFontSize}|${style.fontSize}|${style.fontFamily}`;
};

/** 書体の読み込み完了（`document.fonts.ready` と `loadingdone`）を購読し、解除関数を返す。 */
export const subscribeFontChanges = (onChange: () => void): (() => void) => {
  const { fonts } = document;
  if (fonts === undefined) return () => {};
  let active = true;
  const notify = () => {
    if (active) onChange();
  };
  void fonts.ready.then(notify);
  fonts.addEventListener("loadingdone", notify);
  return () => {
    active = false;
    fonts.removeEventListener("loadingdone", notify);
  };
};

/**
 * 状態バッジの並び。2 件以上あって帯に収まらないときは、1 つのバッジにまとめて件数を出し、詳細に全ての状態の題、本文、復帰の操作を並べる。
 * `collapsed` を渡すと親の判定に従い、渡さず `measureAvailableWidth` を渡すと自分で空き幅を測って切り替える。
 * jsdom など幅が 0 で測れないときは「収まる」扱いにして展開する。隠した複製は作らない。
 */
export function StateBadgeGroup({
  items,
  align = "end",
  collapsed: controlledCollapsed,
  measureAvailableWidth,
  summaryName = "summary",
  onSummaryOpenChange,
}: {
  items: readonly StateBadgeItem[];
  align?: "start" | "end" | undefined;
  /** 親が収まりを判定するときに渡す。省略時は `measureAvailableWidth` で判定する。 */
  collapsed?: boolean | undefined;
  /** 帯の中でこのグループが使える最大幅（px）を返す関数。測れないときは undefined を返す。 */
  measureAvailableWidth?: ((group: HTMLElement) => number | undefined) | undefined;
  /** まとめたバッジの `name`（`playground-code-badge-<name>`）。 */
  summaryName?: string | undefined;
  /**
   * まとめたバッジの詳細の開閉が変わったときに呼ばれる。閉じたときは、バッジへフォーカスを戻す閉じ方だったかを第 2 引数に渡す。
   * 1 件のバッジの詳細を開いたまま、まとめたバッジに替わったときも、開いたとして呼ぶ。
   */
  onSummaryOpenChange?: ((isOpen: boolean, focusedTrigger?: boolean) => void) | undefined;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const cacheRef = useRef<{ widths: Map<string, number>; gap: number; signature: string }>({
    widths: new Map(),
    gap: 0,
    signature: "",
  });
  const [fontsVersion, setFontsVersion] = useState(0);
  const [autoCollapsed, setAutoCollapsed] = useState(false);
  const [holdingSummary, setHoldingSummary] = useState(false);
  const returnFocusRef = useRef(false);
  // constraint: React は DOM を外すときの blur を届けないので、フォーカスのあるバッジの要素を控え、外れたかを見る
  const focusedBadgeRef = useRef<Element | null>(null);
  const wasCollapsedRef = useRef(false);
  // constraint: 開閉の状態は各バッジが持つので、まとめるときに残す要素を決めるために name を控える
  const [opened, setOpened] = useState<{ name: string; namesAtOpen: readonly string[] }>();
  // constraint: まとめたバッジの key に開いていたバッジの name を使い、同じ要素を残して、詳細の開閉とフォーカスを保つ
  const [anchorName, setAnchorName] = useState<string>();

  const itemsKey = items.map(badgeItemKey).join(ITEM_KEY_SEPARATOR);
  const isControlled = controlledCollapsed !== undefined;
  const isSummaryEligible =
    items.length >= MIN_SUMMARY_COUNT && (isControlled ? controlledCollapsed : autoCollapsed);

  if (
    holdingSummary &&
    (items.length === 0 || (!isSummaryEligible && items.length >= MIN_SUMMARY_COUNT))
  ) {
    setHoldingSummary(false);
  }

  // constraint: 1 件の間は測り直さないので、まとめる判定を残すと、次に増えたときに幅を測らずにまとめる
  if (autoCollapsed && !holdingSummary && items.length < MIN_SUMMARY_COUNT) setAutoCollapsed(false);

  const shouldCollapse =
    items.length > 0 && (isSummaryEligible || (holdingSummary && items.length === 1));

  // constraint: 詳細を開いたまま消えたバッジは閉じたことを知らせないので、並びにある name だけを開いているとする
  if (opened !== undefined && !items.some((item) => item.name === opened.name)) {
    setOpened(undefined);
  } else if (opened !== undefined && shouldCollapse) {
    // constraint: 詳細を開いたまま替えるのは、開いた後に知らせが増えたときだけにする。幅が変わっただけのときは替えない。
    // constraint: 親が判定するときは親が増えたことを確かめている。保存の失敗は items に入る前にまとめることがある
    if (isControlled || items.some((item) => !opened.namesAtOpen.includes(item.name))) {
      setAnchorName(opened.name);
      setHoldingSummary(true);
    }
    setOpened(undefined);
  }
  if (anchorName !== undefined && !shouldCollapse) setAnchorName(undefined);

  const keepsDetailOpen =
    opened !== undefined && items.every((item) => opened.namesAtOpen.includes(item.name));

  const holdBadgeFocus = (event: FocusEvent) => {
    focusedBadgeRef.current = event.target.hasAttribute("aria-expanded") ? event.target : null;
  };

  const handleSummaryOpenChange = useCallback(
    (isOpen: boolean, focusedTrigger?: boolean) => {
      onSummaryOpenChange?.(isOpen, focusedTrigger);
      if (isOpen) {
        setHoldingSummary(true);
        return;
      }
      if (focusedTrigger === true) {
        returnFocusRef.current = true;
        // constraint: 閉じた直後の測り直しで戻るときだけ移す。2 フレーム後の幅の変化では移さない
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            returnFocusRef.current = false;
          });
        });
      }
      setHoldingSummary(false);
    },
    [onSummaryOpenChange],
  );

  const notifiedAnchorRef = useRef<string>(undefined);
  useLayoutEffect(() => {
    if (anchorName === undefined) {
      notifiedAnchorRef.current = undefined;
      return;
    }
    if (notifiedAnchorRef.current === anchorName) return;
    notifiedAnchorRef.current = anchorName;
    onSummaryOpenChange?.(true);
  }, [anchorName, onSummaryOpenChange]);

  // constraint: 測り直しの展開は同じタスクの中で再びまとめるので、次のタスクまで展開のままなら控えを捨てる
  useLayoutEffect(() => {
    if (shouldCollapse) return;
    const timer = setTimeout(() => {
      returnFocusRef.current = false;
    });
    return () => clearTimeout(timer);
  }, [shouldCollapse]);

  // constraint: まとめた詳細を閉じて 1 件ずつに戻るときは、並びの先頭のバッジへ移す。詳細の外へ移したフォーカスは奪わない
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (shouldCollapse || !returnFocusRef.current || !root) return;
    const active = document.activeElement;
    if (active !== document.body && !root.contains(active)) return;
    const hadBadgeFocus = focusedBadgeRef.current !== null;
    root.querySelector<HTMLButtonElement>("button")?.focus();
    if (hadBadgeFocus) return;
    // constraint: 押してもフォーカスが移らないブラウザでは、ここで置くフォーカスを、展開が続いたときだけ控える。測り直しの展開は同じタスクの中で再びまとめる
    focusedBadgeRef.current = null;
    queueMicrotask(() => {
      const current = document.activeElement;
      if (current?.hasAttribute("aria-expanded") && root.contains(current)) {
        focusedBadgeRef.current = current;
      }
    });
  }, [shouldCollapse]);

  // constraint: フォーカスを移すのはまとめ方が替わったときだけにする。バッジが消えただけのときは控えを捨てる。
  // constraint: 測り直しの一時的な展開では先頭へ移り、続けてまとめるときにまとめたバッジへ移る
  useLayoutEffect(() => {
    const switched = wasCollapsedRef.current !== shouldCollapse;
    wasCollapsedRef.current = shouldCollapse;
    const badge = focusedBadgeRef.current;
    if (badge === null || badge.isConnected) return;
    focusedBadgeRef.current = null;
    if (!switched || document.activeElement !== document.body) return;
    rootRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
  });

  useEffect(() => subscribeFontChanges(() => setFontsVersion((version) => version + 1)), []);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || items.length === 0 || isControlled) return;

    if (items.length < MIN_SUMMARY_COUNT || measureAvailableWidth === undefined) return;

    const itemKeys = itemsKey === "" ? [] : itemsKey.split(ITEM_KEY_SEPARATOR);

    const evaluate = () => {
      const signature = `${badgeMetricsSignature(root)}|${fontsVersion}`;
      if (cacheRef.current.signature !== signature) {
        cacheRef.current.widths.clear();
        cacheRef.current.signature = signature;
      }

      if (autoCollapsed) {
        if (isBadgeDetailOpen(root)) return;
        const available = measureAvailableWidth(root);
        if (available === undefined) {
          setAutoCollapsed(false);
          return;
        }
        const estimated = estimateBadgesWidth(
          itemKeys,
          cacheRef.current.widths,
          cacheRef.current.gap,
        );
        if (estimated === undefined) {
          if (available > 0) setAutoCollapsed(false);
          return;
        }
        setAutoCollapsed(shouldCollapseForAvailableWidth(estimated, available));
        return;
      }

      const measured = measureExpandedBadges(root, itemKeys);
      if (measured === undefined) return;
      for (const [key, width] of measured.widths) cacheRef.current.widths.set(key, width);
      cacheRef.current.gap = measured.gap;
      cacheRef.current.signature = signature;
      // constraint: 詳細を開いた後に知らせが増えていないときは、幅が変わってもまとめない。まとめると詳細が閉じる
      if (keepsDetailOpen) return;
      const available = measureAvailableWidth(root);
      setAutoCollapsed(shouldCollapseForAvailableWidth(measured.total, available));
    };

    evaluate();
    const resizeObserver = new ResizeObserver(evaluate);
    resizeObserver.observe(root);
    if (root.parentElement) resizeObserver.observe(root.parentElement);
    if (root.parentElement?.parentElement) {
      resizeObserver.observe(root.parentElement.parentElement);
    }
    const detailObserver = new MutationObserver(() => {
      if (!isBadgeDetailOpen(root)) evaluate();
    });
    detailObserver.observe(root, {
      attributes: true,
      attributeFilter: ["aria-expanded"],
      subtree: true,
    });
    window.addEventListener("resize", evaluate);
    return () => {
      resizeObserver.disconnect();
      detailObserver.disconnect();
      window.removeEventListener("resize", evaluate);
    };
  }, [
    items.length,
    itemsKey,
    isControlled,
    autoCollapsed,
    keepsDetailOpen,
    measureAvailableWidth,
    fontsVersion,
  ]);

  if (items.length === 0) return null;

  if (shouldCollapse) {
    const single = items.length === 1 ? items[0] : undefined;
    const tone = single ? single.tone : summaryBadgeTone(items);
    const label = single ? single.label : summaryBadgeLabel(tone, items.length);
    const title = single ? single.title : label;
    const body = single ? (
      single.children
    ) : (
      <ul className={styles["summaryList"]}>
        {items.map((item) => (
          <li className={styles["summaryItem"]} key={item.name}>
            <p className={styles["summaryTitle"]}>{item.title}</p>
            <div className={styles["summaryBody"]}>{item.children}</div>
          </li>
        ))}
      </ul>
    );
    return (
      <div
        className={styles["root"]}
        data-state-badge-group=""
        onBlur={() => {
          focusedBadgeRef.current = null;
          returnFocusRef.current = false;
        }}
        onFocus={holdBadgeFocus}
        ref={rootRef}
      >
        <StateBadge
          align={align}
          key={anchorName ?? summaryName}
          label={label}
          name={summaryName}
          onOpenChange={handleSummaryOpenChange}
          title={title}
          tone={tone}
        >
          {body}
        </StateBadge>
      </div>
    );
  }

  return (
    <div
      className={styles["root"]}
      data-state-badge-group=""
      onBlur={() => {
        focusedBadgeRef.current = null;
      }}
      onFocus={holdBadgeFocus}
      ref={rootRef}
    >
      {items.map((item) => (
        <StateBadge
          align={align}
          key={item.name}
          label={item.label}
          name={item.name}
          onOpenChange={(isOpen) => {
            setOpened((current) => {
              if (isOpen) return { name: item.name, namesAtOpen: items.map(({ name }) => name) };
              return current?.name === item.name ? undefined : current;
            });
          }}
          title={item.title}
          tone={item.tone}
        >
          {item.children}
        </StateBadge>
      ))}
    </div>
  );
}
