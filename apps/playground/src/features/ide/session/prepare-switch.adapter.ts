import { type SwitchDecision, switchDecision } from "../../../domain/project/article-switch.logic";
import { needsSwitchConfirm } from "../../../domain/project/sample-switch";
import { settlePendingReset } from "../../../shared/store/settle-pending-reset";
import type { NodeSession } from "./session.adapter";

/**
 * 記事が別の教材に切り替える前に、確定待ちを終わらせて保存し、切り替えてよいかを返す。コードは実行し直さない。
 * 消えるデータの判定は、単独の画面のサンプルの切り替えと同じにする。
 */
export async function prepareNodeSwitch(session: NodeSession): Promise<SwitchDecision> {
  const settled = await settlePendingReset(session.pendingReset);
  if (settled === "dirty") return { result: "blocked" };
  if (settled === "failed") {
    return { result: "confirm", reason: "初期の状態に戻せませんでした。" };
  }
  const saved = await session.saveForSwitch();
  return switchDecision(
    saved,
    needsSwitchConfirm({
      overLimit: session.overLimit.getSnapshot(),
      saveFailed: session.saveFailed.getSnapshot(),
      savePending: session.savePending.getSnapshot(),
    }),
  );
}
