import type { ToastTone, ToastUndoAction } from "../../base/Toast/Toast";

/** 完了の Toast が自動で消えるまでの時間（ミリ秒）。 */
export const TOAST_SUCCESS_DURATION_MS = 4000;

/** 「取り消す」の付いた Toast が自動で消えるまでの時間（ミリ秒）。 */
export const TOAST_UNDO_DURATION_MS = 5000;

/** 停止解除後に保証する残り時間の下限（ミリ秒）。 */
export const TOAST_RESUME_MIN_MS = 1500;

/** 「これまでの通知」に残す最大件数。 */
export const NOTICE_HISTORY_LIMIT = 20;

/**
 * Toast の種類と「取り消す」の有無から、自動消去までの時間（ミリ秒）を返す。
 * 失敗・注意・お知らせ（取り消し無し）は自動で消さないため `undefined` を返す。
 *
 * @param options - Toast の種類と取り消し操作
 * @returns 自動消去までのミリ秒、または手動で閉じる場合は `undefined`
 */
export function toastAutoDismissMs(options: {
  tone?: ToastTone | undefined;
  undo?: ToastUndoAction | undefined;
}): number | undefined {
  if (options.undo !== undefined) return TOAST_UNDO_DURATION_MS;
  if (options.tone === "success") return TOAST_SUCCESS_DURATION_MS;
  return undefined;
}

/**
 * 一時停止した時点の残り時間を計算する。再開後に操作できるよう、下限を 1.5 秒以上にする。
 *
 * @param remainingMs - 計測開始時点の残り時間（ミリ秒）
 * @param elapsedMs - 経過した時間（ミリ秒）
 * @returns 次の再開時に使う残り時間（ミリ秒）
 */
export function remainingToastMsAfterPause(remainingMs: number, elapsedMs: number): number {
  return Math.max(TOAST_RESUME_MIN_MS, remainingMs - Math.max(0, elapsedMs));
}
