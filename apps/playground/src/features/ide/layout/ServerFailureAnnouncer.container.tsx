import type { Store } from "@fukuemon/node-runtime";
import { LiveRegion } from "@fukuemon/ui";
import { useSyncExternalStore } from "react";

import { readFailureStore, runNoticedStore } from "../state/run-notice.adapter";
import { BOOTING_TITLE, SERVER_FAILED_TITLE } from "../session/messages.logic";
import type { NodeSession } from "../session/session.adapter";

/** 起動中の題の id。失敗の題の id は、失敗の回数なので 1 以上である。 */
const BOOTING_ID = 0;

const useStore = <T,>({ subscribe, getSnapshot }: Store<T>) =>
  useSyncExternalStore(subscribe, getSnapshot);

/**
 * 起動中の題と、起動のコマンドが画面の出る前に終わったときの題を、それぞれ 1 回読み上げる。始められなかった失敗は通知が読むので、読まない。
 * キーの列の「実行」を Toast で知らせている間の起動中の題と、Toast が読み終えた失敗の題は、読まない。
 * 起動の段階は配置とともに作り直すので、読み上げは、プレビューを選んでいない配置でも残るこの場所で行う。
 */
export function ServerFailureAnnouncer({ session }: { session: NodeSession }) {
  const startup = useStore(session.startup);
  const screenShown = useStore(session.screenShown);
  const uncovered = useStore(session.uncovered);
  const bootFailed = useStore(session.bootFailed);
  const failure = useStore(session.serverFailure);
  const runNoticed = useStore(runNoticedStore);
  const readFailure = useStore(readFailureStore);
  const booting =
    !runNoticed &&
    !bootFailed &&
    (startup.kind === "installing" ||
      (startup.kind === "started" && !screenShown && !uncovered && failure === undefined));
  return (
    <LiveRegion
      announcement={
        failure?.kind === "exited" && failure.startFailures !== readFailure
          ? { id: failure.startFailures, text: SERVER_FAILED_TITLE, urgency: "status" }
          : booting
            ? { id: BOOTING_ID, text: BOOTING_TITLE, urgency: "status" }
            : undefined
      }
    />
  );
}
