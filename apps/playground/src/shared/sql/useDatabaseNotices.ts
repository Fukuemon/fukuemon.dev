import type { DatabaseStatus } from "@fukuemon/sql-runtime";

import { useNoticeWhile } from "../notices/useNotices";
import { TAKEOVER_LABEL, heldElsewhereText, isDatabaseUnavailable } from "./database-access.logic";
import type { Takeover } from "./takeover.adapter";
import { useTakeoverState } from "./useTakeover";

/** DB が止まった通知の題。通知と、結果の表示で同じ文にする。 */
export const DATABASE_STOPPED_TITLE = "DB が停止しました";
const TRANSACTION_TITLE = "トランザクションが開いたままです";

/**
 * DB が止まったこと、別のタブが DB を使っていること、開いたままのトランザクションを「今の状態」の通知にする。
 * 配置が替わっても、SQL のペインを隠しても作り直されないコンポーネントから呼ぶ。
 */
export function useDatabaseNotices({
  database,
  stoppedHint,
  transactionHint,
  takeover,
}: {
  database: DatabaseStatus | undefined;
  /** 停止の通知の本文にする、復帰の案内。 */
  stoppedHint: string;
  /** 最後の実行がトランザクションを開いたままにしたときだけ渡す案内。 */
  transactionHint: string | undefined;
  /** 別のタブが使っている通知の「このタブで使う」。 */
  takeover?: Takeover | undefined;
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
  const switched = database?.kind === "switched";
  const { phase } = useTakeoverState(takeover);
  const held = heldElsewhereText(switched ? "switched" : "in-use", phase === "unanswered");
  useNoticeWhile(
    "db-in-use",
    inUse
      ? {
          kind: "warning",
          label: held.title,
          title: held.title,
          message: held.message,
          ...(takeover && {
            action: { label: TAKEOVER_LABEL, onAction: () => void takeover.take() },
          }),
        }
      : undefined,
    // constraint: 切り替えられたタブは画面に別のものを出していることがあるので、Toast も出す
    { toast: switched },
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
