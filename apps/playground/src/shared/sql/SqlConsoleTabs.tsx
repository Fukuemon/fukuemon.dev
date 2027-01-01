import { PaneTabs } from "@fukuemon/ui";
import type { ReactNode, Ref } from "react";

import { EDITOR_ICON, RESULT_ICON } from "../layout/Icons";
import { useTyping } from "../layout/typing";
import type { LayoutMode } from "../layout/useLayoutMode";
import type { SqlConsolePanes } from "./useSqlPanes";
import styles from "./SqlConsoleTabs.module.css";

type SqlConsoleTabsProps = {
  /** 「エディタ」のタブの中身。 */
  input: ReactNode;
  /** 「結果」のタブの中身。 */
  results: ReactNode;
  /** 「結果」のタブの固定の見出しの帯に出す件数と時間。エラーや未実行のときは undefined。 */
  resultSummary?: string | undefined;
  /** 行を省略した結果のときに、件数と時間の後に出す文。 */
  truncatedSummary?: string | undefined;
  /** 件数と時間の文を、帯の高さを保ったまま隠すときは true にする。読み上げにも出さない。 */
  summaryHidden?: boolean | undefined;
  /** タブの並びの直上に置く帯。 */
  footer?: ReactNode;
  panes: SqlConsolePanes;
  mode: Exclude<LayoutMode, "wide">;
  embedded: boolean;
  rootRef: Ref<HTMLDivElement>;
  /** タブの帯を出さないときは true にする。 */
  controlled?: boolean;
};

/**
 * 狭い配置の、「エディタ」「結果」と extra のタブ。
 * タブは、低い画面では左に、記事に埋め込んだときは上に、ほかは下に置く。
 * 結果のタブでは見出しの帯をスクロールの外に常設して固定する。
 */
export function SqlConsoleTabs({
  input,
  results,
  resultSummary,
  truncatedSummary,
  summaryHidden = false,
  footer,
  panes,
  mode,
  embedded,
  rootRef,
  controlled = false,
}: SqlConsoleTabsProps) {
  const { typing } = useTyping();
  return (
    <div className={styles["root"]} ref={rootRef}>
      <PaneTabs
        footer={footer}
        items={[
          {
            id: "input",
            label: "エディタ",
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
                    <p
                      className={styles["resultSummary"]}
                      data-hidden={summaryHidden || undefined}
                      data-sql-result-summary=""
                    >
                      {resultSummary}
                    </p>
                  )}
                  {truncatedSummary !== undefined && (
                    <p className={styles["resultSummary"]} data-hidden={summaryHidden || undefined}>
                      {truncatedSummary}
                    </p>
                  )}
                </div>
                <div className={styles["result"]}>{results}</div>
              </div>
            ),
          },
          ...(panes.extra ?? []),
        ]}
        label="SQL のペイン"
        onSelect={panes.onSelect}
        placement={
          controlled || typing ? "none" : mode === "short" ? "start" : embedded ? "top" : "bottom"
        }
        selectedId={panes.selected}
        testId="playground-code-sql-tabs"
        mark={{ "data-element": "SQL のペインのタブ", "data-kind": "操作" }}
      />
    </div>
  );
}
