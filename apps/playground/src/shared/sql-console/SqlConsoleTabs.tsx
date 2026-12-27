import { PaneTabs } from "@fukuemon/ui";
import type { ReactNode, Ref } from "react";

import { EDITOR_ICON, RESULT_ICON } from "../layout/Icons";
import type { LayoutMode } from "../layout/useLayoutMode";
import { StateBadgeGroup, type StateBadgeItem } from "../notices/StateBadgeGroup";
import { ToastHost } from "../notices/ToastHost";
import type { SqlConsolePanes } from "./useSqlPanes";
import styles from "./SqlConsoleTabs.module.css";

const naturalTextWidth = (element: HTMLElement): number => {
  const range = document.createRange();
  range.selectNodeContents(element);
  let total = 0;
  for (const rect of range.getClientRects()) {
    total += rect.width;
  }
  return Math.ceil(Math.max(total, element.getBoundingClientRect().width));
};

/** 結果の見出しの帯で状態バッジに使える幅を返す。見出しがあるときは見出しの本来の 1 行幅を除いて収まりを判定する。 */
const measureResultBadgesWidth = (group: HTMLElement): number | undefined => {
  const header = group.closest<HTMLElement>("[data-sql-result-header]");
  if (header === null || header.clientWidth <= 0) return undefined;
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
};

type SqlConsoleTabsProps = {
  /** 「入力」のタブの中身。 */
  input: ReactNode;
  /** 「結果」のタブの中身。 */
  results: ReactNode;
  /** 「結果」のタブの固定の見出しの帯に出す件数と時間。エラーや未実行のときは undefined。 */
  resultSummary?: string | undefined;
  /** 「結果」のタブの見出しの帯の右端へ出す状態のバッジ。 */
  resultBadges: readonly StateBadgeItem[];
  panes: SqlConsolePanes;
  mode: Exclude<LayoutMode, "wide">;
  embedded: boolean;
  rootRef: Ref<HTMLDivElement>;
};

/**
 * 狭い配置の、「入力」「結果」と extra のタブ。
 * タブは、低い画面では左に、記事に埋め込んだときは上に、ほかは下に置く。
 * 結果のタブでは見出しの帯をスクロールの外に常設して固定し、右端にバッジを置く。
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
                <div className={styles["resultHeader"]} data-sql-result-header="">
                  {resultSummary !== undefined && (
                    <p className={styles["resultSummary"]} data-sql-result-summary="">
                      {resultSummary}
                    </p>
                  )}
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
                <div className={styles["result"]}>{results}</div>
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
        mark={{ "data-element": "SQL のペインのタブ", "data-kind": "操作" }}
      />
    </div>
  );
}
