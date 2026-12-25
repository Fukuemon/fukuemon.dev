import { PaneTabs } from "@fukuemon/ui";
import type { ReactNode, Ref } from "react";

import { EDITOR_ICON, RESULT_ICON } from "../layout/Icons";
import type { LayoutMode } from "../layout/useLayoutMode";
import { StateBadgeGroup, type StateBadgeItem } from "../notices/StateBadgeGroup";
import { ToastHost } from "../notices/ToastHost";
import type { SqlConsolePanes } from "./useSqlPanes";
import styles from "./SqlConsoleTabs.module.css";

const RESULT_EDGE_PADDING_PX = 16;
const SUMMARY_GAP_PX = 8;

const naturalTextWidth = (element: HTMLElement): number => {
  const range = document.createRange();
  range.selectNodeContents(element);
  let total = 0;
  for (const rect of range.getClientRects()) {
    total += rect.width;
  }
  return Math.ceil(Math.max(total, element.getBoundingClientRect().width));
};

/** 結果の欄で状態バッジに使える幅を返す。見出しがあるときは見出しの本来の 1 行幅を除いて収まりを判定する。 */
const measureResultBadgesWidth = (group: HTMLElement): number | undefined => {
  const header = group.closest<HTMLElement>("[data-sql-result-header]");
  if (header !== null) {
    if (header.clientWidth <= 0) return undefined;
    const style = getComputedStyle(header);
    const padLeft = Number.parseFloat(style.paddingLeft) || 0;
    const padRight = Number.parseFloat(style.paddingRight) || 0;
    const gap = Number.parseFloat(style.columnGap) || 0;
    const innerWidth = Math.max(0, header.clientWidth - padLeft - padRight);
    if (innerWidth === 0) return 0;
    const summary = header.querySelector<HTMLElement>("[data-sql-result-summary]");
    if (summary === null) return innerWidth;
    const summaryWidth = naturalTextWidth(summary);
    if (summaryWidth <= 0) return innerWidth;
    return Math.max(0, innerWidth - summaryWidth - gap);
  }
  const pane = group.closest<HTMLElement>("[data-sql-result-pane]");
  if (!pane || pane.clientWidth <= 0) return undefined;
  const innerWidth = Math.max(0, pane.clientWidth - RESULT_EDGE_PADDING_PX);
  if (innerWidth === 0) return 0;
  const summary = pane.querySelector<HTMLElement>("[data-sql-result-summary]");
  if (summary === null) return innerWidth;
  const summaryWidth = summary.getBoundingClientRect().width;
  if (summaryWidth <= 0) return innerWidth;
  return Math.max(0, innerWidth - summaryWidth - SUMMARY_GAP_PX);
};

type SqlConsoleTabsProps = {
  /** 「入力」のタブの中身。 */
  input: ReactNode;
  /** 「結果」のタブの中身。 */
  results: ReactNode;
  /** 「結果」のタブで見出しがあるときにスクロールの外へ固定する見出しの文。 */
  resultSummary?: string | undefined;
  /** 「結果」のタブの右端へ出す状態のバッジ。 */
  resultBadges: readonly StateBadgeItem[];
  panes: SqlConsolePanes;
  mode: Exclude<LayoutMode, "wide">;
  embedded: boolean;
  rootRef: Ref<HTMLDivElement>;
};

/**
 * 狭い配置の、「入力」「結果」と extra のタブ。
 * タブは、低い画面では左に、記事に埋め込んだときは上に、ほかは下に置く。
 * 結果のタブで見出しがあるときは、見出しの行をスクロールの外に固定して右端にバッジを置く。
 */
export function SqlConsoleTabs({
  input,
  results,
  resultSummary,
  resultBadges,
  panes,
  mode,
  embedded,
  rootRef,
}: SqlConsoleTabsProps) {
  return (
    <div className={styles["root"]} ref={rootRef}>
      <PaneTabs
        items={[
          {
            id: "input",
            label: "入力",
            icon: EDITOR_ICON,
            content: <div className={styles["input"]}>{input}</div>,
          },
          {
            id: "result",
            label: "結果",
            icon: RESULT_ICON,
            content: (
              <div className={styles["resultPane"]} data-sql-result-pane="">
                {resultSummary !== undefined && (
                  <div className={styles["resultHeader"]} data-sql-result-header="">
                    <p className={styles["resultSummary"]} data-sql-result-summary="">
                      {resultSummary}
                    </p>
                    {resultBadges.length > 0 && (
                      <div className={styles["resultHeaderBadges"]}>
                        <StateBadgeGroup
                          align="end"
                          items={resultBadges}
                          measureAvailableWidth={measureResultBadgesWidth}
                          summaryName="sql-result-summary"
                        />
                      </div>
                    )}
                  </div>
                )}
                <div className={styles["result"]}>{results}</div>
                {resultSummary === undefined && resultBadges.length > 0 && (
                  <div className={styles["resultBadges"]}>
                    <StateBadgeGroup
                      align="end"
                      items={resultBadges}
                      measureAvailableWidth={measureResultBadgesWidth}
                      summaryName="sql-result-summary"
                    />
                  </div>
                )}
              </div>
            ),
          },
          ...(panes.extra ?? []),
        ].map((item) => ({
          ...item,
          content: <ToastHost active={item.id === panes.selected}>{item.content}</ToastHost>,
        }))}
        label="SQL のペイン"
        onSelect={panes.onSelect}
        placement={mode === "short" ? "start" : embedded ? "top" : "bottom"}
        selectedId={panes.selected}
        testId="playground-code-sql-tabs"
      />
    </div>
  );
}
