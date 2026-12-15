import type { SqlResult } from "@fukuemon/sql-runtime";

import { PlanTree } from "./PlanTree";
import { toPlanView } from "./plan";
import { RowsTable } from "./RowsTable";

/** 1 つの文の結果。実行計画、影響した行の数、行の表のどれかを出す。 */
export function ResultBody({ result }: { result: SqlResult }) {
  const plan = toPlanView(result);
  if (plan?.kind === "json") return <PlanTree plan={plan.plan} />;
  if (plan?.kind === "text") {
    return (
      <section
        aria-label="実行計画"
        className="scroll-fade-end scroll-fade-code overflow-x-auto bg-code-surface focus-visible:focus-ring"
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- 横に送る領域は、キーボードで送れるよう tabIndex={0} を付ける (WCAG 2.1.1)
        tabIndex={0}
      >
        <pre className="font-mono text-code-text p-2 text-code-compact">{plan.text}</pre>
      </section>
    );
  }
  if (result.fields.length === 0) {
    return (
      <p className="text-body-compact text-text">
        実行しました。{result.affectedRows.toLocaleString()} 行に影響しました。
      </p>
    );
  }
  return <RowsTable result={result} />;
}
