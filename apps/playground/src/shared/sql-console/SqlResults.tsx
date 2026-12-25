import { Loading } from "@fukuemon/ui";
import type { ReactNode } from "react";

import { ResultView } from "./ResultView";
import type { ShownResult } from "./useSqlRun";
import styles from "./SqlResults.module.css";

type SqlResultsProps = {
  /** 親の高さを埋めて、この欄だけを送る。 */
  dense: boolean;
  progress: string | undefined;
  /** 狭い配置で、結果の欄の上端に置く状態のバッジの帯。 */
  badges: ReactNode;
  shown: ShownResult | undefined;
};

/** 実行の結果の欄。待っていること、状態のバッジ、最後の実行の結果を、この順に出す。 */
export function SqlResults({ dense, progress, badges, shown }: SqlResultsProps) {
  return (
    <section
      aria-label="実行の結果"
      data-testid="playground-code-sql-result"
      className={dense ? `${styles["root"]} ${styles["dense"]}` : styles["root"]}
    >
      {progress !== undefined && <Loading density="compact" label={progress} />}
      {badges}
      {shown && <ResultView key={shown.id} response={shown.response} />}
    </section>
  );
}
