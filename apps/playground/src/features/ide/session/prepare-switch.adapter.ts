import type { SwitchDecision } from "../../../domain/project/article-switch.logic";
import { needsSwitchConfirm } from "../../../domain/project/sample-switch";
import { decideSwitch } from "../../../infrastructure/article-link/article-connection";
import type { NodeSession } from "./session.adapter";

/**
 * 記事が別の教材に切り替える前に、確定待ちを終わらせて保存し、切り替えてよいかを返す。コードは実行し直さない。
 * 消えるデータの判定は、単独の画面のサンプルの切り替えと同じにする。
 */
export function prepareNodeSwitch(session: NodeSession): Promise<SwitchDecision> {
  return decideSwitch(
    session.pendingReset,
    () => session.saveForSwitch(),
    () =>
      needsSwitchConfirm({
        overLimit: session.overLimit.getSnapshot(),
        saveFailed: session.saveFailed.getSnapshot(),
        savePending: session.savePending.getSnapshot(),
      }),
    "node",
  );
}
