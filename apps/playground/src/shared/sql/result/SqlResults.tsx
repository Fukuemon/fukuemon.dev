import { Loading, Notice } from "@fukuemon/ui";

import { ResultView } from "./ResultView";
import { DATABASE_STOPPED_TITLE } from "../useDatabaseNotices";
import type { ShownResult } from "../useSqlRun";
import styles from "./SqlResults.module.css";

type SqlResultsProps = {
  /** 親の高さを埋めて、この欄だけを送る。 */
  dense: boolean;
  progress: string | undefined;
  /** 見出しの行をこの中で描くか。狭い配置ではスクロールの外の帯へ出すため false にする。 */
  showSummary?: boolean | undefined;
  /** DB が止まっている間に渡す復帰の案内。渡すと、結果の代わりに停止の知らせを出す。 */
  stopped?: string | undefined;
  shown: ShownResult | undefined;
};

/** 実行の結果の欄。待っていること、最後の実行の結果を、この順に出す。どちらも無いときは、まだ実行していないことを出す。 */
export function SqlResults({
  dense,
  progress,
  showSummary = true,
  stopped,
  shown,
}: SqlResultsProps) {
  return (
    <section
      aria-label="実行の結果"
      data-element="結果の表"
      data-testid="playground-code-sql-result"
      className={dense ? `${styles["root"]} ${styles["dense"]}` : styles["root"]}
    >
      {stopped !== undefined ? (
        <Notice density="compact" title={DATABASE_STOPPED_TITLE} tone="danger">
          {stopped}
        </Notice>
      ) : (
        <>
          {progress !== undefined && <Loading density="compact" label={progress} />}
          {shown && (
            <ResultView key={shown.id} response={shown.response} showSummary={showSummary} />
          )}
          {progress === undefined && shown === undefined && (
            <p className={styles["empty"]}>まだ実行していません</p>
          )}
        </>
      )}
    </section>
  );
}
