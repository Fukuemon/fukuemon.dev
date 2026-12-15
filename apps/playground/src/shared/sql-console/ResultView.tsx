import { Notice } from "@fukuemon/ui";
import type { SqlResponse } from "@fukuemon/sql-runtime";

import { ResultBody } from "./ResultBody";
import { formatMs } from "./result";

export type ResultViewProps = { response: SqlResponse };

/**
 * 1 回の実行の結果。複数の文を実行したときは、最後の文の結果を出す。
 * 配置によらず compact の密度で描き、行の結果は、左に行の番号の列を置いた格子の表にする。
 */
export function ResultView({ response }: ResultViewProps) {
  if ("error" in response) {
    const { message, code, position } = response.error;
    // constraint: SQLSTATE を持つのは Postgres が返したエラーだけである。読み込みの失敗と異常終了では、取り消した文は無い
    if (code === undefined) {
      return (
        <Notice density="compact" isAlert title="実行できませんでした" tone="danger">
          <span className="font-mono break-all whitespace-pre-wrap">{message}</span>
        </Notice>
      );
    }
    return (
      <Notice density="compact" isAlert title="SQL が失敗しました" tone="danger">
        <span className="font-mono break-all whitespace-pre-wrap">{message}</span>
        <span className="block">
          SQLSTATE {code}
          {position !== undefined && `、${position} 文字目`}
        </span>
        <span className="block">この実行の文は、全て取り消しました。</span>
      </Notice>
    );
  }
  const last = response.results.at(-1);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="text-compact text-text-secondary">
        {response.results.length} 個の文を {formatMs(response.ms)} で実行しました。
      </p>
      {last && <ResultBody result={last} />}
    </div>
  );
}
