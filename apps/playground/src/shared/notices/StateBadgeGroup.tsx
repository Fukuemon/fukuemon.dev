import type { AnchoredStatusTone } from "@fukuemon/ui";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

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

const MIN_SUMMARY_COUNT = 2;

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

/** 展開したバッジ群の横幅（各バッジの合計幅と間の余白）を測る。測れない環境では 0 を返す。 */
export const measureExpandedBadgesWidth = (group: HTMLElement): number => {
  const children = [...group.children];
  if (children.length === 0) return 0;
  let total = 0;
  for (const child of children) {
    const width = child.getBoundingClientRect().width;
    if (width <= 0) return 0;
    total += width;
  }
  const gap = Number.parseFloat(getComputedStyle(group).columnGap) || 0;
  return Math.ceil(total + gap * (children.length - 1));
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
  onMeasureExpandedWidth,
}: {
  items: readonly StateBadgeItem[];
  align?: "start" | "end" | undefined;
  /** 親が収まりを判定するときに渡す。省略時は `measureAvailableWidth` で判定する。 */
  collapsed?: boolean | undefined;
  /** 帯の中でこのグループが使える最大幅（px）を返す関数。測れないときは undefined か 0 を返す。 */
  measureAvailableWidth?: ((group: HTMLElement) => number | undefined) | undefined;
  /** まとめたバッジの `name`（`playground-code-badge-<name>`）。 */
  summaryName?: string | undefined;
  /** 展開中に測れた全バッジの合計幅（px）を親へ知らせる。 */
  onMeasureExpandedWidth?: ((key: string, width: number) => void) | undefined;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const measuredRef = useRef<{ key: string; width: number } | null>(null);
  const [autoCollapsed, setAutoCollapsed] = useState(false);

  const itemsKey = items.map((item) => `${item.name}:${item.label}`).join("|");
  const isControlled = controlledCollapsed !== undefined;
  const shouldCollapse =
    items.length >= MIN_SUMMARY_COUNT && (isControlled ? controlledCollapsed : autoCollapsed);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || items.length === 0) return;

    if (isControlled) {
      if (controlledCollapsed) return;
      const width = measureExpandedBadgesWidth(root);
      if (width > 0) onMeasureExpandedWidth?.(itemsKey, width);
      return;
    }

    if (items.length < MIN_SUMMARY_COUNT || measureAvailableWidth === undefined) return;

    const evaluate = () => {
      if (measuredRef.current?.key !== itemsKey) {
        if (autoCollapsed) {
          setAutoCollapsed(false);
          return;
        }
        const width = measureExpandedBadgesWidth(root);
        if (width <= 0) return;
        measuredRef.current = { key: itemsKey, width };
      }
      const available = measureAvailableWidth(root);
      if (available === undefined || available <= 0) {
        setAutoCollapsed(false);
        return;
      }
      setAutoCollapsed(measuredRef.current.width > available);
    };

    evaluate();
    const observer = new ResizeObserver(evaluate);
    if (root.parentElement) observer.observe(root.parentElement);
    window.addEventListener("resize", evaluate);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", evaluate);
    };
  }, [
    items.length,
    itemsKey,
    isControlled,
    controlledCollapsed,
    autoCollapsed,
    measureAvailableWidth,
    onMeasureExpandedWidth,
  ]);

  if (items.length === 0) return null;

  if (shouldCollapse) {
    const tone = summaryBadgeTone(items);
    const label = summaryBadgeLabel(tone, items.length);
    return (
      <div className={styles["root"]} data-state-badge-group="" ref={rootRef}>
        <StateBadge align={align} label={label} name={summaryName} title={label} tone={tone}>
          <ul className={styles["summaryList"]}>
            {items.map((item) => (
              <li className={styles["summaryItem"]} key={item.name}>
                <p className={styles["summaryTitle"]}>{item.title}</p>
                <div className={styles["summaryBody"]}>{item.children}</div>
              </li>
            ))}
          </ul>
        </StateBadge>
      </div>
    );
  }

  return (
    <div className={styles["root"]} data-state-badge-group="" ref={rootRef}>
      {items.map((item) => (
        <StateBadge
          align={align}
          key={item.name}
          label={item.label}
          name={item.name}
          title={item.title}
          tone={item.tone}
        >
          {item.children}
        </StateBadge>
      ))}
    </div>
  );
}
