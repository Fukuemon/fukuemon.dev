import type { SqlResult } from "@fukuemon/sql-runtime";

import { PlanTree } from "./PlanTree";
import { toPlanView } from "./plan";
import { RowsTable } from "./RowsTable";
import styles from "./ResultBody.module.css";

/** 1 つの文の結果。実行計画、影響した行の数、行の表のどれかを出す。 */
export function ResultBody({ result }: { result: SqlResult }) {
  const plan = toPlanView(result);
  if (plan?.kind === "json") return <PlanTree plan={plan.plan} />;
  if (plan?.kind === "text") {
    return (
      <section
        aria-label="実行計画"
        className={styles["plan"]}
        data-focus-ring="outer"
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- 横に送る領域は、キーボードで送れるよう tabIndex={0} を付ける (WCAG 2.1.1)
        tabIndex={0}
      >
        <pre className={styles["planText"]}>{plan.text}</pre>
      </section>
    );
  }
  if (result.fields.length === 0) {
    return (
      <p className={styles["affected"]}>
        実行しました。{result.affectedRows.toLocaleString()} 行に影響しました。
      </p>
    );
  }
  return <RowsTable result={result} />;
}
