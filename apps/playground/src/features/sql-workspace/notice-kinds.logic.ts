/** SQL だけの画面が出す知らせ。 */
export type SqlOnlyNoticeKind = "save-failed" | "cannot-save" | "reset-failed";

/**
 * 出す知らせを、出す順に返す。保存の失敗は、保存できるときだけ出す。
 */
export function sqlOnlyNoticeKinds({
  canSave,
  saveFailed,
  resetFailed,
}: {
  canSave: boolean;
  saveFailed: boolean;
  resetFailed: boolean;
}): SqlOnlyNoticeKind[] {
  const kinds: SqlOnlyNoticeKind[] = [];
  if (canSave && saveFailed) kinds.push("save-failed");
  if (!canSave) kinds.push("cannot-save");
  if (resetFailed) kinds.push("reset-failed");
  return kinds;
}
