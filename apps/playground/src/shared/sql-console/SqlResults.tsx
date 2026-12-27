import { Loading } from "@fukuemon/ui";

import { ResultView } from "./ResultView";
import type { ShownResult } from "./useSqlRun";
import styles from "./SqlResults.module.css";

type SqlResultsProps = {
  /** 親の高さを埋めて、この欄だけを送る。 */
  dense: boolean;
  progress: string | undefined;
  /** 見出しの行をこの中で描くか。狭い配置ではスクロールの外の帯へ出すため false にする。 */
  showSummary?: boolean | undefined;
  /** 見出しの横に行の省略バッジを出すか。狭い配置では見出しの帯の右端へまとめるため false にする。 */
  showTruncatedBadge?: boolean | undefined;
  shown: ShownResult | undefined;
};

/** 実行の結果の欄。待っていること、最後の実行の結果を、この順に出す。 */
export function SqlResults({
  dense,
  progress,
  showSummary = true,
  showTruncatedBadge = true,
  shown,
}: SqlResultsProps) {
  return (
    <section
      aria-label="実行の結果"
      data-element="結果の表"
      data-testid="playground-code-sql-result"
      className={dense ? `${styles["root"]} ${styles["dense"]}` : styles["root"]}
    >
      {progress !== undefined && <Loading density="compact" label={progress} />}
      {shown && (
        <ResultView
          key={shown.id}
          response={shown.response}
          showSummary={showSummary}
          showTruncatedBadge={showTruncatedBadge}
        />
      )}
    </section>
  );
}
