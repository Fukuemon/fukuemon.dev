import type { StateBadgeItem } from "../../shared/notices/StateBadgeGroup";
import { useAnnounceWhen, useToastWhile } from "../../shared/notices/useNotices";
import type { SqlOnlyNoticeKind } from "./notice-kinds.logic";

const SAVE_FAILED = {
  title: "SQL を保存できませんでした",
  message:
    "ブラウザの保存の容量が足りないか、保存できない状態です。次に SQL を変えたときに、もう一度保存します。",
};

/** SQL だけの画面の Toast と読み上げ。配置が替わっても作り直されない場所で呼ぶ。 */
export function useSqlOnlyNotices(kinds: readonly SqlOnlyNoticeKind[]): void {
  useToastWhile(
    kinds.includes("reset-failed")
      ? {
          title: "初期の状態に戻せませんでした",
          message:
            "DB か保存した SQL を消せませんでした。もう一度「初期の状態に戻す」を押してください。",
          tone: "danger",
          urgency: "alert",
        }
      : undefined,
  );
  useAnnounceWhen(
    kinds.includes("save-failed") ? `${SAVE_FAILED.title} ${SAVE_FAILED.message}` : undefined,
  );
}

/** SQL の画面の保存の状態のバッジの一覧を返す。出す知らせは sqlOnlyNoticeKinds で決める。 */
export function sqlOnlyBadgeItems(kinds: readonly SqlOnlyNoticeKind[]): StateBadgeItem[] {
  const items: StateBadgeItem[] = [];
  if (kinds.includes("save-failed")) {
    items.push({
      name: "save-failed",
      tone: "warning",
      label: "保存失敗",
      title: SAVE_FAILED.title,
      children: SAVE_FAILED.message,
    });
  }
  if (kinds.includes("cannot-save")) {
    items.push({
      name: "cannot-save",
      tone: "warning",
      label: "保存不可",
      title: "SQL を保存できません",
      children:
        "このブラウザでは IndexedDB を使えないので、ページを閉じると変えた SQL が消えます。",
    });
  }
  return items;
}
