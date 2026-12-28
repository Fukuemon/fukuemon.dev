import type { DatabaseStatus } from "@fukuemon/sql-runtime";

import { useNoticeWhile } from "../notices/useNotices";

/** DB が止まった通知の題。通知と、結果の表示で同じ文にする。 */
export const DATABASE_STOPPED_TITLE = "DB が停止しました";
const TRANSACTION_TITLE = "トランザクションが開いたままです";

/**
 * DB が止まったことと、開いたままのトランザクションを「今の状態」の通知にする。
 * 配置が替わっても、SQL のペインを隠しても作り直されないコンポーネントから呼ぶ。
 */
export function useDatabaseNotices({
  database,
  stoppedHint,
  transactionHint,
}: {
  database: DatabaseStatus | undefined;
  /** 停止の通知の本文にする、復帰の案内。 */
  stoppedHint: string;
  /** 最後の実行がトランザクションを開いたままにしたときだけ渡す案内。 */
  transactionHint: string | undefined;
}): void {
  const stopped = database?.kind === "stopped";
  useNoticeWhile(
    "db-stopped",
    stopped
      ? {
          kind: "danger",
          label: DATABASE_STOPPED_TITLE,
          title: DATABASE_STOPPED_TITLE,
          message: stoppedHint,
        }
      : undefined,
  );
  useNoticeWhile(
    "transaction",
    // constraint: 停止した DB のトランザクションは残らないので、停止の間は出さない
    transactionHint !== undefined && !stopped
      ? {
          kind: "info",
          label: "トランザクション中",
          title: TRANSACTION_TITLE,
          message: transactionHint,
        }
      : undefined,
  );
}
