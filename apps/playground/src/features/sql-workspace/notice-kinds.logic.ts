/** SQL だけの画面のヘッダの下に出す知らせ。 */
export type SqlOnlyNoticeKind = "save-failed" | "cannot-save" | "reset-failed";

/**
 * 出す知らせを、出す順に返す。保存の失敗と保存できない状態は、ヘッダの保存の状態が無い埋め込みのときだけ出す。
 * 保存の失敗は、保存できるときだけ出す。リセットの失敗は、埋め込むかによらず出す。
 */
export function sqlOnlyNoticeKinds({
  embedded,
  canSave,
  saveFailed,
  resetFailed,
}: {
  embedded: boolean;
  canSave: boolean;
  saveFailed: boolean;
  resetFailed: boolean;
}): SqlOnlyNoticeKind[] {
  const kinds: SqlOnlyNoticeKind[] = [];
  if (embedded && canSave && saveFailed) kinds.push("save-failed");
  if (embedded && !canSave) kinds.push("cannot-save");
  if (resetFailed) kinds.push("reset-failed");
  return kinds;
}
