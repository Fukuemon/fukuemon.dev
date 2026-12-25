import { Notice } from "@fukuemon/ui";
import type { SqlResponse, SqlResult } from "@fukuemon/sql-runtime";

import { StateBadge } from "../notices/StateBadge";
import type { StateBadgeItem } from "../notices/StateBadgeGroup";
import { ResultBody } from "./ResultBody";
import { formatResultSummary } from "./result";
import styles from "./ResultView.module.css";

/** 結果の行を切り詰めたときの、状態バッジ 1 件のデータを返す。 */
export const truncatedBadgeItem = (result: SqlResult): StateBadgeItem => ({
  name: "truncated",
  tone: "warning",
  label: "行を省略",
  title: "結果の行を切りました",
  children: (
    <>
      全体の {result.totalRows.toLocaleString()} 行のうち、先頭の{" "}
      {result.rows.length.toLocaleString()} 行を表示しています。
    </>
  ),
});

export type ResultViewProps = {
  response: SqlResponse;
  /** 見出しの行をこの中で描くか。狭い配置ではスクロールの外の帯へ出すため false にする。 */
  showSummary?: boolean | undefined;
  /** 見出しの横に行の省略バッジを出すか。狭い配置では見出しの帯の右端へまとめるため false にする。 */
  showTruncatedBadge?: boolean | undefined;
};

/**
 * 1 回の実行の結果。複数の文を実行したときは、最後の文の結果を出す。
 * 配置によらず compact の密度で描き、行の結果は、左に行の番号の列を置いた格子の表にする。
 */
export function ResultView({
  response,
  showSummary = true,
  showTruncatedBadge = true,
}: ResultViewProps) {
  if ("error" in response) {
    const { message, code, position } = response.error;
    // constraint: SQLSTATE を持つのは Postgres が返したエラーだけである。読み込みの失敗と異常終了では、取り消した文は無い
    if (code === undefined) {
      return (
        <Notice density="compact" isAlert title="実行できませんでした" tone="danger">
          <span className={styles["message"]}>{message}</span>
        </Notice>
      );
    }
    return (
      <Notice density="compact" isAlert title="SQL が失敗しました" tone="danger">
        <span className={styles["message"]}>{message}</span>
        <span className={styles["block"]}>
          SQLSTATE {code}
          {position !== undefined && `、${position} 文字目`}
        </span>
        <span className={styles["block"]}>この実行の文は、全て取り消しました。</span>
      </Notice>
    );
  }
  const last = response.results.at(-1);
  const truncated = last?.truncated ? truncatedBadgeItem(last) : undefined;
  return (
    <div className={styles["root"]}>
      {showSummary && (
        <div className={styles["heading"]}>
          <p className={styles["summary"]} data-sql-result-summary="">
            {formatResultSummary(response.results.length, response.ms)}
          </p>
          {showTruncatedBadge && truncated !== undefined && (
            <StateBadge
              align="start"
              label={truncated.label}
              name={truncated.name}
              title={truncated.title}
              tone={truncated.tone}
            >
              {truncated.children}
            </StateBadge>
          )}
        </div>
      )}
      {last && <ResultBody result={last} />}
    </div>
  );
}
