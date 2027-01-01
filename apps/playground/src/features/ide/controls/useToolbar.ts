import { useEffect, useRef, useState, useTransition } from "react";

import { useArticleCommand } from "../../../infrastructure/article-link/useArticleCommand";
import { noticeReturnFocusRef } from "../../../shared/notices/return-focus";
import { useResettingNotice } from "../../../shared/notices/useResettingNotice";
import { type ResetFailure, resetNeedsConfirm } from "../../../shared/store/pending-reset";
import { useStore } from "../../../shared/store/useStore";
import { resetFailureOf } from "../../../shared/sql/reset-failure.logic";
import { useForgetUnavailableFailure } from "../../../shared/sql/useForgetUnavailableFailure";
import type { NodeSession } from "../session/session.adapter";
import type { Startup } from "../session/session-state.logic";

/** 実行のボタンを押せるか。記事の枠の起動前と、自動の npm install が成功して終わったか省かれた後に押せる (apps/playground/adr/node-runtime-boot.md)。 */
export const canRun = (startup: Startup) =>
  startup.kind === "idle" || startup.kind === "waiting-run" || startup.kind === "started";

/** 実行環境を再起動する関数を返す。確定の途中なら「初期の状態に戻しています」の知らせを出す。ヘッダの外の再起動のボタンも、これを通す。 */
export function useSessionRestart(session: NodeSession): () => void {
  const notifyResetting = useResettingNotice(session.pendingReset.state);
  return () => {
    notifyResetting();
    void session.restart();
  };
}

/**
 * ページのヘッダが出す、実行、初期の状態に戻す、知らせの状態と操作。
 * run は起動のコマンドを実行し、実行の間は running を true にする。失敗は session の commandFailed で出す。
 * run と restart は、確定の途中なら「初期の状態に戻しています」の知らせを notifyResetting で出す。
 * reset は、確認のダイアログを開いたまま初期の状態に戻し、終えてから閉じる。戻せなかったときは、その理由を resetFailure に入れる。
 * 広い配置（narrow が false）で戻せたときは、ダイアログが閉じた後に、フォーカスを runRef の実行のボタンへ移す。
 */
export function useToolbar(session: NodeSession, narrow: boolean) {
  const busy = useStore(session.busy);
  const startup = useStore(session.startup);
  const bootFailed = useStore(session.bootFailed);
  const [running, startRunning] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetFailure, setResetFailure] = useState<ResetFailure>();
  const pendingState = useStore(session.pendingReset.state);
  const pendingFailed = useStore(session.pendingReset.failed);
  const confirmRequested = useStore(session.pendingReset.confirmRequested);
  useForgetUnavailableFailure(session.database?.status, resetFailure ?? pendingFailed, () => {
    setResetFailure(undefined);
    session.pendingReset.failed.set(undefined);
  });
  const focusAfterReset = useRef(false);
  const runRef = useRef<HTMLButtonElement>(null);

  // constraint: 広い配置では、戻した後に「実行」へ移すので、<dialog> が閉じた後の描画で移す。狭い配置では、「…」から開いたダイアログは「…」へ戻るが、「お知らせ」の面から開いたダイアログは戻し先の件数のボタンが消えて body に落ちることがある
  useEffect(() => {
    if (!focusAfterReset.current || confirming || confirmRequested) return;
    focusAfterReset.current = false;
    if (!narrow) {
      runRef.current?.focus();
      return;
    }
    // constraint: 閉じた <dialog> の中の要素は、次の描画まで activeElement に残る
    const active = document.activeElement;
    if (active === document.body || active?.closest("dialog:not([open])")) {
      noticeReturnFocusRef.current?.focus();
    }
  }, [confirming, confirmRequested, narrow]);

  const notifyResetting = useResettingNotice(session.pendingReset.state);
  const run = (onSettled?: (started: boolean) => void) => {
    notifyResetting();
    startRunning(() => session.run(onSettled).catch(() => undefined));
  };
  const runnable = !bootFailed && canRun(startup);
  useArticleCommand("run", () => {
    if (!busy && runnable && !running) run();
    else notifyResetting();
  });
  const restart = useSessionRestart(session);

  // constraint: 戻し終えるまで確認のダイアログを閉じない。戻せなかったときは、<dialog> がフォーカスを開いた元へ戻す
  const otherTabSaved = useStore(session.otherTabSaved);
  const reset = () => {
    setResetting(true);
    let askAgain = false;
    setResetFailure(undefined);
    session.pendingReset.failed.set(undefined);
    session.pendingReset.failedPaths.set([]);
    session
      .reset(otherTabSaved ? { discardOtherTabs: true } : {})
      .then(() => {
        focusAfterReset.current = true;
      })
      .catch((error: unknown) => {
        // constraint: 確認を開いた後に別のタブが保存したときは、閉じずに文を足して、もう一度確認する
        if (error === resetNeedsConfirm) {
          askAgain = true;
          return;
        }
        console.error("初期の状態に戻せない", error);
        setResetFailure(resetFailureOf(session.database?.status));
      })
      .finally(() => {
        setResetting(false);
        if (askAgain) return;
        setConfirming(false);
        session.pendingReset.confirmRequested.set(false);
      });
  };

  return {
    busy,
    startup,
    canRun: runnable,
    hasSaved: useStore(session.hasSaved),
    versionChanged: useStore(session.versionChanged),
    saveFailed: useStore(session.saveFailed),
    overLimit: useStore(session.overLimit),
    savePending: useStore(session.savePending),
    savedAt: useStore(session.savedAt),
    commandFailed: useStore(session.commandFailed),
    restartWarning: useStore(session.restartWarning),
    bootFailed,
    reloadNotice: useStore(session.reloadNotice),
    terminalFetchFailures: useStore(session.terminalFetchFailures),
    terminalFetchFailureKind: useStore(session.terminalFetchFailureKind),
    running,
    run,
    restart,
    notifyResetting,
    runRef,
    confirming: confirming || confirmRequested,
    openConfirm: () => {
      // constraint: DB を書き換えていなければ、消すのを遅らせて取り消せるようにする
      if (session.databaseWritten.getSnapshot() || session.inTransaction.getSnapshot()) {
        setConfirming(true);
        void session.checkOtherTab();
      } else if (!session.busy.getSnapshot()) {
        session.pendingReset.start();
        // constraint: 別のタブの保存があるときは、5 秒の「取り消す」を待たずに確認に替える
        void session.checkOtherTab().then((changed) => {
          if (!changed || session.pendingReset.state.getSnapshot() !== "pending") return;
          session.pendingReset.undo();
          setConfirming(true);
        });
      }
    },
    cancelConfirm: () => {
      setConfirming(false);
      session.pendingReset.confirmRequested.set(false);
    },
    pendingState,
    resetting,
    otherTabSaved,
    resetFailure: resetFailure ?? pendingFailed,
    failedPaths: useStore(session.pendingReset.failedPaths),
    reset,
  };
}
