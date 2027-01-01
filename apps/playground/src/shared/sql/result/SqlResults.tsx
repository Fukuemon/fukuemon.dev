import { Loading, Notice } from "@fukuemon/ui";

import { ResultView } from "./ResultView";
import {
  DATABASE_IN_USE_MESSAGE,
  DATABASE_IN_USE_TITLE,
  DATABASE_STOPPED_TITLE,
} from "../useDatabaseNotices";
import type { ShownResult } from "../useSqlRun";
import styles from "./SqlResults.module.css";

type SqlResultsProps = {
  /** 親の高さを埋めて、この欄だけを送る。 */
  dense: boolean;
  progress: string | undefined;
  /** 実行する前の案内に入れる、この面の実行のボタンの名前。 */
  runLabel: string;
  /** 見出しの行をこの中で描くか。狭い配置ではスクロールの外の帯へ出すため false にする。 */
  showSummary?: boolean | undefined;
  /** DB が止まっている間に渡す復帰の案内。渡すと、結果の代わりに停止の知らせを出す。 */
  stopped?: string | undefined;
  /** 別のタブが DB を使っている間は true にする。結果の代わりにその理由を出す。 */
  inUse?: boolean | undefined;
  shown: ShownResult | undefined;
};

/** 実行の結果の欄。待っていること、最後の実行の結果を、この順に出す。どちらも無いときは、まだ実行していないことと、実行の操作を中央に出す。 */
export function SqlResults({
  dense,
  progress,
  runLabel,
  showSummary = true,
  stopped,
  inUse = false,
  shown,
}: SqlResultsProps) {
  const notRun = !inUse && stopped === undefined && progress === undefined && shown === undefined;
  const classNames = [styles["root"], dense && styles["dense"], notRun && styles["fill"]];
  return (
    <section
      aria-label="実行の結果"
      data-element="結果の表"
      data-sql-result=""
      data-testid="playground-code-sql-result"
      className={classNames.filter(Boolean).join(" ")}
    >
      {inUse ? (
        <Notice density="compact" title={DATABASE_IN_USE_TITLE} tone="warning">
          {DATABASE_IN_USE_MESSAGE}
        </Notice>
      ) : stopped !== undefined ? (
        <Notice density="compact" title={DATABASE_STOPPED_TITLE} tone="danger">
          {stopped}
        </Notice>
      ) : (
        <>
          {progress !== undefined && <Loading density="compact" label={progress} />}
          {shown && (
            <ResultView key={shown.id} response={shown.response} showSummary={showSummary} />
          )}
          {notRun && (
            <div className={styles["empty"]}>
              <p>まだ実行していません</p>
              <p>「{runLabel}」を押すと、ここに結果が出ます。</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
