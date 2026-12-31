import type { SwitchDecision } from "../../domain/project/article-switch.logic";
import { needsSwitchConfirm } from "../../domain/project/sample-switch";
import { decideSwitch } from "../../infrastructure/article-link/article-connection";
import type { SqlSession } from "./session.adapter";

/**
 * 記事が別の教材に切り替える前に、確定待ちを終わらせて入力欄の SQL を保存し、切り替えてよいかを返す。SQL は実行しない。
 * 消えるデータの判定は、単独の画面のサンプルの切り替えと同じにする。
 */
export function prepareSqlSwitch(session: SqlSession): Promise<SwitchDecision> {
  return decideSwitch(
    session.pendingReset,
    () => session.save(),
    () =>
      needsSwitchConfirm({
        overLimit: false,
        saveFailed: session.saveFailed.getSnapshot(),
        savePending: session.queryUnsaved.getSnapshot(),
        databaseWritten: session.databaseWritten.getSnapshot(),
        running: session.running.getSnapshot(),
        inTransaction: session.inTransaction.getSnapshot(),
      }),
    "sql",
  );
}
