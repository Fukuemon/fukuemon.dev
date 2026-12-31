import { Notice } from "@fukuemon/ui";
import type { SqlResponse } from "@fukuemon/sql-runtime";

import { ResultBody } from "./ResultBody";
import { formatResultSummary, formatTruncatedSummary } from "./result";
import styles from "./ResultView.module.css";

/** ResultView の props。response がエラーのときは知らせだけを出し、showSummary は使わない。showSummary は省くと true。 */
export type ResultViewProps = {
  response: SqlResponse;
  /** 見出しの行をこの中で描くか。狭い配置ではスクロールの外の帯へ出すため false にする。 */
  showSummary?: boolean | undefined;
};

/**
 * 1 回の実行の結果。複数の文を実行したときは、最後の文の結果を出す。
 * 配置によらず compact の密度で描き、行の結果は、左に行の番号の列を置いた格子の表にする。
 */
export function ResultView({ response, showSummary = true }: ResultViewProps) {
  if ("error" in response) {
    const { message, code, position } = response.error;
    // constraint: SQLSTATE を持つのは Postgres が返したエラーだけである。読み込みの失敗と異常終了では、取り消した文は無い
    if (code === undefined) {
      return (
        <Notice density="compact" isAlert title="実行できませんでした" tone="danger">
          <div className={styles["detail"]}>
            <span className={styles["message"]}>{message}</span>
          </div>
        </Notice>
      );
    }
    return (
      <Notice density="compact" isAlert title="SQL を実行できませんでした" tone="danger">
        <div className={styles["detail"]}>
          <span className={styles["message"]}>{message}</span>
          <span className={styles["block"]}>
            SQLSTATE {code}
            {position !== undefined && `、${position} 文字目`}
          </span>
          <span className={styles["block"]}>この実行による変更は、全て取り消しました。</span>
        </div>
      </Notice>
    );
  }
  const last = response.results.at(-1);
  return (
    <div className={styles["root"]}>
      {showSummary && (
        <div className={styles["heading"]}>
          <p className={styles["summary"]} data-sql-result-summary="">
            {formatResultSummary(response.results.length, response.ms)}
          </p>
          {last?.truncated && (
            <p className={styles["summary"]}>
              {formatTruncatedSummary(last.rows.length, last.totalRows)}
            </p>
          )}
        </div>
      )}
      {last && <ResultBody result={last} />}
    </div>
  );
}
