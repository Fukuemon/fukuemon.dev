import type { DatabaseStatus } from "@fukuemon/sql-runtime";
import { Loading } from "@fukuemon/ui";

import { ResultView } from "./ResultView";
import { StoppedNotice, TransactionNotice } from "./SqlNotices";
import type { ShownResult } from "./useSqlRun";
import styles from "./SqlResults.module.css";

type SqlResultsProps = {
  /** 親の高さを埋めて、この欄だけを送る。 */
  dense: boolean;
  progress: string | undefined;
  database: DatabaseStatus;
  stoppedHint: string | undefined;
  transactionHint: string | undefined;
  shown: ShownResult | undefined;
};

/** 実行の結果の欄。待っていること、DB が止まったこと、開いたままのトランザクション、最後の実行の結果を、この順に出す。 */
export function SqlResults({
  dense,
  progress,
  database,
  stoppedHint,
  transactionHint,
  shown,
}: SqlResultsProps) {
  return (
    <section
      aria-label="実行の結果"
      data-testid="playground-code-sql-result"
      className={dense ? `${styles["root"]} ${styles["dense"]}` : styles["root"]}
    >
      {progress !== undefined && <Loading density="compact" label={progress} />}
      {database.kind === "stopped" && <StoppedNotice reason={database.reason} hint={stoppedHint} />}
      {transactionHint !== undefined && shown?.response.inTransaction === true && (
        <TransactionNotice hint={transactionHint} />
      )}
      {shown && <ResultView key={shown.id} response={shown.response} />}
    </section>
  );
}
