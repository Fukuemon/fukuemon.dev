import type { DatabaseStatus } from "@fukuemon/sql-runtime";

import { useNoticeWhile } from "../notices/useNotices";
import { isDatabaseUnavailable } from "./database-access.logic";

/** DB が止まった通知の題。通知と、結果の表示で同じ文にする。 */
export const DATABASE_STOPPED_TITLE = "DB が停止しました";
/** 別のタブが DB を使っている通知の題と本文。結果の表示と同じ文にする。 */
export const DATABASE_IN_USE_TITLE = "DB は別のタブで使っています";
export const DATABASE_IN_USE_MESSAGE =
  "この教材の DB を使えるタブは 1 つだけです。別のタブを閉じてから、もう一度実行してください。";
const TRANSACTION_TITLE = "トランザクションが開いたままです";

/**
 * DB が止まったこと、別のタブが DB を使っていること、開いたままのトランザクションを「今の状態」の通知にする。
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
  const inUse = isDatabaseUnavailable(database);
  useNoticeWhile(
    "db-in-use",
    inUse
      ? {
          kind: "warning",
          label: DATABASE_IN_USE_TITLE,
          title: DATABASE_IN_USE_TITLE,
          message: DATABASE_IN_USE_MESSAGE,
        }
      : undefined,
  );
  useNoticeWhile(
    "transaction",
    // constraint: 停止した DB と開けない DB にはトランザクションが無いので、その間は出さない
    transactionHint !== undefined && !stopped && !inUse
      ? {
          kind: "info",
          label: "トランザクション中",
          title: TRANSACTION_TITLE,
          message: transactionHint,
        }
      : undefined,
  );
}
