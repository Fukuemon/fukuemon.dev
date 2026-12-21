import { Notice } from "@fukuemon/ui";

import type { SqlOnlyNoticeKind } from "./notice-kinds.logic";

/** SQL だけの画面のヘッダの下の知らせ。出す知らせは sqlOnlyNoticeKinds で決め、渡された順に並べる。 */
export function SqlOnlyNotices({ kinds }: { kinds: readonly SqlOnlyNoticeKind[] }) {
  return kinds.map((kind) => {
    switch (kind) {
      case "save-failed":
        return (
          <Notice isAlert key={kind} title="SQL を保存できませんでした" tone="warning">
            ブラウザの保存の容量が足りないか、保存できない状態です。次に SQL
            を変えたときに、もう一度保存します。
          </Notice>
        );
      case "cannot-save":
        return (
          <Notice key={kind} title="SQL を保存できません" tone="warning">
            このブラウザでは IndexedDB を使えないので、ページを閉じると変えた SQL が消えます。
          </Notice>
        );
      case "reset-failed":
        return (
          <Notice isAlert key={kind} title="初期の状態に戻せませんでした" tone="danger">
            DB か保存した SQL を消せませんでした。もう一度「初期の状態に戻す」を押してください。
          </Notice>
        );
    }
  });
}
