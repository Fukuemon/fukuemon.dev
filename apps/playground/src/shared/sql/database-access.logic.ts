import type { DatabaseStatus } from "@fukuemon/sql-runtime";

/** このタブが、ほかのタブに取られていて DB を使えない状態なら true を返す。初めから使えないときと、切り替えられたときを含む。DB を持たない画面では status を省く。 */
export const isDatabaseUnavailable = (status: DatabaseStatus | undefined): boolean =>
  status?.kind === "in-use" || status?.kind === "switched";

/** 「このタブで使う」のボタンの名前。 */
export const TAKEOVER_LABEL = "このタブで使う";

const IN_USE = {
  title: "DB は別のタブで使っています",
  message:
    "この教材の DB を使えるタブは 1 つだけです。「このタブで使う」を押すと、このタブに切り替えます。別のタブで確定していないトランザクションは取り消されます。",
};
const SWITCHED = {
  title: "DB を別のタブに切り替えました",
  message:
    "このタブの DB は閉じました。確定した変更は残っています。また使うときは「このタブで使う」を押してください。",
};
const INTERRUPTED = "実行中の SQL は止めました。その SQL の変更は残っていません。";
const UNANSWERED = {
  title: "別のタブが応答しません",
  message: "この教材を開いている別のタブを閉じてから、もう一度「このタブで使う」を押してください。",
};

/**
 * 使えない状態の通知と結果の欄に出す、題と本文。unanswered は、直前の切り替えに別のタブの応答が無かったことである。
 * 切り替えで実行中の SQL を止めたときは、切り替えられたタブの本文に、その文を足す。
 */
export const heldElsewhereText = (
  status: DatabaseStatus | undefined,
  unanswered: boolean,
): { title: string; message: string } => {
  if (unanswered) return UNANSWERED;
  if (status?.kind !== "switched") return IN_USE;
  if (!status.interrupted) return SWITCHED;
  return { ...SWITCHED, message: `${SWITCHED.message}${INTERRUPTED}` };
};
