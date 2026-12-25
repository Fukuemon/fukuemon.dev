import { StateBadge } from "../../shared/notices/StateBadge";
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

/** SQL の実行の行に並べる、保存の状態のバッジ。出す知らせは sqlOnlyNoticeKinds で決める。 */
export function SqlOnlyBadges({ kinds }: { kinds: readonly SqlOnlyNoticeKind[] }) {
  return (
    <>
      {kinds.includes("save-failed") && (
        <StateBadge
          align="start"
          label="保存失敗"
          name="save-failed"
          title={SAVE_FAILED.title}
          tone="warning"
        >
          {SAVE_FAILED.message}
        </StateBadge>
      )}
      {kinds.includes("cannot-save") && (
        <StateBadge
          align="start"
          label="保存不可"
          name="cannot-save"
          title="SQL を保存できません"
          tone="warning"
        >
          このブラウザでは IndexedDB を使えないので、ページを閉じると変えた SQL が消えます。
        </StateBadge>
      )}
    </>
  );
}
