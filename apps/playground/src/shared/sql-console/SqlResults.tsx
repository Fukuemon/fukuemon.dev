import { Loading } from "@fukuemon/ui";

import { ResultView } from "./ResultView";
import type { ShownResult } from "./useSqlRun";
import styles from "./SqlResults.module.css";

type SqlResultsProps = {
  /** 親の高さを埋めて、この欄だけを送る。 */
  dense: boolean;
  progress: string | undefined;
  /** 見出しの横に行の省略バッジを出すか。狭い配置では結果の欄の右上にまとめるため false にする。 */
  showTruncatedBadge?: boolean | undefined;
  shown: ShownResult | undefined;
};

/** 実行の結果の欄。待っていること、最後の実行の結果を、この順に出す。 */
export function SqlResults({ dense, progress, showTruncatedBadge = true, shown }: SqlResultsProps) {
  return (
    <section
      aria-label="実行の結果"
      data-testid="playground-code-sql-result"
      className={dense ? `${styles["root"]} ${styles["dense"]}` : styles["root"]}
    >
      {progress !== undefined && <Loading density="compact" label={progress} />}
      {shown && (
        <ResultView
          key={shown.id}
          response={shown.response}
          showTruncatedBadge={showTruncatedBadge}
        />
      )}
    </section>
  );
}
