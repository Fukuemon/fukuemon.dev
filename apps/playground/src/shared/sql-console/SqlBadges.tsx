import type { DatabaseStatus } from "@fukuemon/sql-runtime";
import { useToast } from "@fukuemon/ui";
import { useEffect } from "react";

import type { StateBadgeItem } from "../notices/StateBadgeGroup";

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

/** DB が止まったことと、開いたままのトランザクションのバッジの一覧を返す。どちらも無いときは空の配列を返す。 */
export function sqlBadgeItems({
  database,
  stoppedHint,
  transactionHint,
}: {
  database: DatabaseStatus;
  /** 停止の理由の後に出す、復帰の案内。 */
  stoppedHint: string | undefined;
  /** 最後の実行がトランザクションを開いたままにしたときだけ渡す案内。 */
  transactionHint: string | undefined;
}): StateBadgeItem[] {
  const items: StateBadgeItem[] = [];
  if (database.kind === "stopped") {
    items.push({
      name: "stopped",
      tone: "danger",
      label: "DB 停止",
      title: "DB が止まりました",
      children: (
        <>
          {database.reason}。{stoppedHint}
        </>
      ),
    });
  }
  if (transactionHint !== undefined) {
    items.push({
      name: "transaction",
      tone: "info",
      label: "未確定",
      title: "トランザクションを開いています",
      children: transactionHint,
    });
  }
  return items;
}
