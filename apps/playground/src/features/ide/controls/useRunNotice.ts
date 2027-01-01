import { type ToastOptions, useToast } from "@fukuemon/ui";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

import { focusShownPane } from "../../../shared/layout/focus-shown-pane";
import { useStore } from "../../../shared/store/useStore";
import {
  RUN_STARTED_TITLE,
  SERVER_FAILED_TITLE,
  SERVER_FAILED_TOAST_MESSAGE,
  bootFailureToast,
} from "../session/messages.logic";
import type { NodeSession } from "../session/session.adapter";
import { readFailureStore, runNoticedStore } from "../state/run-notice.adapter";

/** プレビューのペインが画面に出ているか。URL の欄は、起動を待つ間のペインにもある。 */
const isPreviewShown = () => {
  const url = document.querySelector('[data-testid="playground-code-url"]');
  if (!url) return false;
  return (
    typeof url.checkVisibility !== "function" || url.checkVisibility({ visibilityProperty: true })
  );
};

/**
 * キーの列の「実行」の開始と失敗を Toast で知らせる。入力中はプレビューが隠れ、押しても画面が変わらないためである。
 * プレビューが見えているときは、そこに出るので知らせない。
 * 知らせるのは、押したその実行だけである。session の launches が増えると、ほかの実行か起動し直しが始まったとみなして終える。
 *
 * @param session - 起動の失敗、画面が出たこと、実行と起動し直しの始まりを知らせるセッション
 * @param run - 実行する操作。呼んだその場で session の launches を増やす。確定待ちのときは、onSettled で実行が始まるかを知らせる
 * @param showLog - 失敗の Toast の「ログを見る」を押したときに呼ぶ
 * @returns キーの列に渡す runWithNotice と、今の実行の失敗の通知も Toast にするかの noticed
 */
export function useRunNotice(
  session: NodeSession,
  run: (onSettled?: (started: boolean) => void) => void,
  showLog: () => void,
) {
  const { show } = useToast();
  const noticed = useStore(runNoticedStore);
  const dismissFailure = useRef<() => void>(undefined);
  const showLogRef = useRef(showLog);
  useLayoutEffect(() => {
    showLogRef.current = showLog;
  });

  const showFailure = useCallback(
    (failure: number | "boot", options: Pick<ToastOptions, "title" | "message">, log: boolean) => {
      readFailureStore.set(failure);
      dismissFailure.current = show({
        ...options,
        tone: "danger",
        urgency: "alert",
        testId: "playground-code-run-failed",
        ...(log && {
          action: {
            label: "ログを見る",
            onAction: () => {
              showLogRef.current();
              dismissFailure.current?.();
              // constraint: Toast を消すと、隠れた「…」へフォーカスを戻して失う。「ログ」へ切り替える描画の後に移す
              requestAnimationFrame(focusShownPane);
            },
          },
        }),
      });
    },
    [show],
  );
  const clearFailure = useCallback(() => {
    dismissFailure.current?.();
    readFailureStore.set(undefined);
  }, []);

  useEffect(
    () =>
      session.serverFailure.subscribe(() => {
        const failure = session.serverFailure.getSnapshot();
        if (failure === undefined) clearFailure();
        else if (failure.kind === "exited" && runNoticedStore.getSnapshot()) {
          showFailure(
            failure.startFailures,
            { title: SERVER_FAILED_TITLE, message: SERVER_FAILED_TOAST_MESSAGE },
            true,
          );
        }
      }),
    [session, showFailure, clearFailure],
  );
  useEffect(
    () =>
      session.workspace.subscribe(() => {
        const toast = bootFailureToast(session.workspace.getSnapshot().reason);
        const read = readFailureStore.getSnapshot() === "boot";
        if (toast === undefined) {
          if (read) clearFailure();
        } else if (!read && runNoticedStore.getSnapshot()) showFailure("boot", toast, false);
      }),
    [session, showFailure, clearFailure],
  );
  useEffect(
    () =>
      session.screenShown.subscribe(() => {
        if (!session.screenShown.getSnapshot()) return;
        runNoticedStore.set(false);
        dismissFailure.current?.();
      }),
    [session],
  );
  useEffect(() => session.launches.subscribe(() => runNoticedStore.set(false)), [session]);
  useEffect(
    () => () => {
      runNoticedStore.set(false);
      readFailureStore.set(undefined);
    },
    [],
  );

  /** 確定待ちのある実行。確定の後に実行が始まれば showStarted を呼び、始まらなければ実行の印を外す。 */
  const runAfterPendingReset = (showStarted: () => void) => {
    let launch: number | undefined;
    run((started) => {
      // constraint: 確定を待つ間にほかの実行か起動し直しが始まったら、この実行の知らせは終えている
      if (session.launches.getSnapshot() !== launch) return;
      if (!started) {
        runNoticedStore.set(false);
        return;
      }
      // constraint: 単独のページは確定の起動し直しの後にここへ来るので、画面か失敗の後に開始を知らせない
      if (runNoticedStore.getSnapshot() && readFailureStore.getSnapshot() === undefined) {
        showStarted();
      }
    });
    launch = session.launches.getSnapshot();
  };

  const runWithNotice = () => {
    dismissFailure.current?.();
    const hidden = !isPreviewShown();
    const showStarted = () => {
      if (!hidden) return;
      show({
        title: RUN_STARTED_TITLE,
        tone: "success",
        urgency: "status",
        testId: "playground-code-run-started",
      });
    };
    if (session.pendingReset.state.getSnapshot() === "none") {
      showStarted();
      run();
    } else {
      runAfterPendingReset(showStarted);
    }
    // constraint: run は launches を増やして前の知らせを終えるので、この実行の印はその後に付ける
    runNoticedStore.set(hidden);
  };

  return { noticed, runWithNotice };
}
