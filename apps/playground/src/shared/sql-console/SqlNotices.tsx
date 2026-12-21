import { Notice } from "@fukuemon/ui";

/** DB が止まったことと、その理由。hint は理由の後に出す、復帰の案内である。 */
export function StoppedNotice({ reason, hint }: { reason: string; hint: string | undefined }) {
  return (
    <Notice density="compact" isAlert title="DB が止まりました" tone="danger">
      {reason}。{hint}
    </Notice>
  );
}

/** 最後の実行がトランザクションを開いたままにしたことの案内。 */
export function TransactionNotice({ hint }: { hint: string }) {
  return (
    <Notice density="compact" title="トランザクションを開いています">
      {hint}
    </Notice>
  );
}
