import type { DatabaseStatus } from "@fukuemon/sql-runtime";
import { useToast } from "@fukuemon/ui";
import { useEffect } from "react";

import { StateBadge } from "../notices/StateBadge";

/** 読み上げ済みの停止の状態。配置が替わって作り直しても、同じ停止を読み直さない。 */
const announced = new WeakSet<DatabaseStatus>();

/** DB が止まったことを、止まった状態ごとに 1 度だけ読み上げる。 */
export function useAnnounceStopped(database: DatabaseStatus, hint: string | undefined): void {
  const { announce } = useToast();
  useEffect(() => {
    if (database.kind !== "stopped" || announced.has(database)) return;
    announced.add(database);
    announce(`DB が止まりました ${database.reason}。${hint ?? ""}`, "alert");
  }, [database, hint, announce]);
}

/** DB が止まったことと、開いたままのトランザクションのバッジ。どちらも無いときは何も出さない。 */
export function SqlBadges({
  database,
  stoppedHint,
  transactionHint,
}: {
  database: DatabaseStatus;
  /** 停止の理由の後に出す、復帰の案内。 */
  stoppedHint: string | undefined;
  /** 最後の実行がトランザクションを開いたままにしたときだけ渡す案内。 */
  transactionHint: string | undefined;
}) {
  return (
    <>
      {database.kind === "stopped" && (
        <StateBadge
          align="start"
          label="DB 停止"
          name="stopped"
          title="DB が止まりました"
          tone="danger"
        >
          {database.reason}。{stoppedHint}
        </StateBadge>
      )}
      {transactionHint !== undefined && (
        <StateBadge
          align="start"
          label="未確定"
          name="transaction"
          title="トランザクションを開いています"
          tone="info"
        >
          {transactionHint}
        </StateBadge>
      )}
    </>
  );
}
