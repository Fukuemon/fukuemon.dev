import { LiveRegion } from "@fukuemon/ui";
import { useSyncExternalStore } from "react";

import { SERVER_FAILED_TITLE } from "../session/messages.logic";
import type { NodeSession } from "../session/session.adapter";

/**
 * 起動のコマンドが画面の出る前に終わったときに、題を 1 回読み上げる。始められなかった失敗は通知が読むので、読まない。
 * プレビューを選んでいない配置でも読むよう、配置が替わっても残る場所に置く。
 */
export function ServerFailureAnnouncer({ session }: { session: NodeSession }) {
  const { subscribe, getSnapshot } = session.serverFailure;
  const failure = useSyncExternalStore(subscribe, getSnapshot);
  return (
    <LiveRegion
      announcement={
        failure?.kind === "exited"
          ? { id: failure.startFailures, text: SERVER_FAILED_TITLE, urgency: "status" }
          : undefined
      }
    />
  );
}
