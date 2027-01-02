import { useNoticeWhile, useToastWhile } from "../../shared/notices/useNotices";
import {
  OTHER_TAB_CHOOSE_LABEL,
  OTHER_TAB_NOTICE_MESSAGE,
  OTHER_TAB_NOTICE_TITLE,
} from "../../shared/lib/other-tab";
import { SQL_SAVE_CANNOT_DETAIL, SQL_SAVE_FAILED_DETAIL } from "./messages.logic";
import type { SqlOnlyNoticeKind } from "./notice-kinds.logic";

/**
 * SQL だけの画面の保存と初期の状態に戻す失敗の通知。配置が替わっても作り直されない場所で呼ぶ。
 * toastAction が true のときは、保存の失敗の Toast にも「保存」のボタンを置く。
 */
export function useSqlOnlyNotices(
  kinds: readonly SqlOnlyNoticeKind[],
  onSave: () => void,
  { toastAction, onChoose }: { toastAction: boolean; onChoose: () => void },
): void {
  const resetMessage = kinds.includes("reset-in-use")
    ? "この教材の DB を別のタブで使っているため、消せません。DB と保存した SQL は前のままです。「このタブで使う」を押してから、もう一度「初期の状態に戻す」を押してください。"
    : kinds.includes("reset-failed")
      ? "DB または保存した SQL を削除できませんでした。もう一度「初期の状態に戻す」を押してください。"
      : undefined;
  useToastWhile(
    resetMessage
      ? {
          title: "初期の状態に戻せませんでした",
          message: resetMessage,
          tone: "danger",
          urgency: "alert",
        }
      : undefined,
  );
  const save = kinds.includes("cannot-save")
    ? { title: "保存できません", message: SQL_SAVE_CANNOT_DETAIL }
    : kinds.includes("save-failed")
      ? { title: "保存できませんでした", message: SQL_SAVE_FAILED_DETAIL }
      : undefined;
  useNoticeWhile(
    "other-tab",
    kinds.includes("other-tab")
      ? {
          kind: "danger",
          label: "保存していません",
          title: OTHER_TAB_NOTICE_TITLE,
          message: OTHER_TAB_NOTICE_MESSAGE,
          action: { label: OTHER_TAB_CHOOSE_LABEL, onAction: onChoose },
        }
      : undefined,
    { toast: true, toastAction: true },
  );
  useNoticeWhile(
    "save",
    save && {
      kind: "danger",
      label: save.title,
      ...save,
      ...(kinds.includes("save-failed") &&
        !kinds.includes("cannot-save") && { action: { label: "保存", onAction: onSave } }),
    },
    { toast: true, toastAction },
  );
}
