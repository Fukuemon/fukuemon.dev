import { useToast } from "@fukuemon/ui";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import {
  RUN_STARTED_TITLE,
  SERVER_FAILED_TITLE,
  SERVER_FAILED_TOAST_MESSAGE,
} from "../session/messages.logic";
import type { NodeSession } from "../session/session.adapter";
import { runNoticeStore } from "../state/run-notice.adapter";

/** プレビューのペインが画面に出ているか。URL の欄は、起動を待つ間のペインにもある。 */
const isPreviewShown = () =>
  document
    .querySelector('[data-testid="playground-code-url"]')
    ?.checkVisibility({ visibilityProperty: true }) === true;

/**
 * キーの列の「実行」の開始と失敗を Toast で知らせる。入力中はプレビューが隠れ、押しても画面が変わらないためである。
 * プレビューが見えているときは、そこに出るので知らせない。
 *
 * @param session - 起動の失敗と画面が出たことを知らせるセッション
 * @param run - 実行する操作
 * @param showLog - 失敗の Toast の「ログを見る」を押したときに呼ぶ
 * @returns キーの列に渡す runWithNotice と、起動のコマンドを始められなかった通知も Toast にするかの noticed
 */
export function useRunNotice(session: NodeSession, run: () => void, showLog: () => void) {
  const { show } = useToast();
  const [noticed, setNoticed] = useState(false);
  const dismissFailure = useRef<() => void>(undefined);
  const showLogRef = useRef(showLog);
  useLayoutEffect(() => {
    showLogRef.current = showLog;
  });

  useEffect(
    () =>
      session.serverFailure.subscribe(() => {
        const failure = session.serverFailure.getSnapshot();
        if (failure === undefined) {
          dismissFailure.current?.();
          return;
        }
        const notice = runNoticeStore.getSnapshot();
        if (failure.kind !== "exited" || !notice || failure.startFailures <= notice.after) return;
        runNoticeStore.set({ ...notice, startQuiet: false });
        dismissFailure.current = show({
          title: SERVER_FAILED_TITLE,
          message: SERVER_FAILED_TOAST_MESSAGE,
          tone: "danger",
          urgency: "alert",
          testId: "playground-code-run-failed",
          action: {
            label: "ログを見る",
            onAction: () => {
              showLogRef.current();
              dismissFailure.current?.();
            },
          },
        });
      }),
    [session, show],
  );
  useEffect(
    () =>
      session.screenShown.subscribe(() => {
        if (!session.screenShown.getSnapshot()) return;
        runNoticeStore.set(undefined);
        setNoticed(false);
      }),
    [session],
  );
  useEffect(() => () => runNoticeStore.set(undefined), []);

  const runWithNotice = () => {
    dismissFailure.current?.();
    const hidden = !isPreviewShown();
    setNoticed(hidden);
    if (hidden) {
      // constraint: 知らせ済みの失敗がまだ出ている間に after を上げると、その失敗の題をもう一度読む
      const after = runNoticeStore.getSnapshot()?.after ?? session.startFailures.getSnapshot();
      runNoticeStore.set({ after, startQuiet: true });
      show({
        title: RUN_STARTED_TITLE,
        tone: "success",
        urgency: "status",
        testId: "playground-code-run-started",
      });
    } else if (session.serverFailure.getSnapshot() === undefined) {
      runNoticeStore.set(undefined);
    }
    run();
  };

  return { noticed, runWithNotice };
}
