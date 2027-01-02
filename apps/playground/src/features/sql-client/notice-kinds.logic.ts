import type { ResetFailure } from "../../shared/store/pending-reset";

/** SQL だけの画面が出す知らせ。 */
export type SqlOnlyNoticeKind =
  | "other-tab"
  | "save-failed"
  | "cannot-save"
  | "reset-failed"
  | "reset-in-use";

/**
 * 出す知らせを、出す順に返す。保存の失敗は、保存できるときだけ出す。
 */
export function sqlOnlyNoticeKinds({
  canSave,
  saveFailed,
  resetFailure,
  conflicted = false,
}: {
  canSave: boolean;
  saveFailed: boolean;
  conflicted?: boolean;
  resetFailure: ResetFailure | undefined;
}): SqlOnlyNoticeKind[] {
  const kinds: SqlOnlyNoticeKind[] = [];
  if (conflicted) kinds.push("other-tab");
  if (canSave && saveFailed) kinds.push("save-failed");
  if (!canSave) kinds.push("cannot-save");
  if (resetFailure) kinds.push(resetFailure === "in-use" ? "reset-in-use" : "reset-failed");
  return kinds;
}
