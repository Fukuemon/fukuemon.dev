import { type ActionMenuItem, Button, ConfirmDialog } from "@fukuemon/ui";
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { isRepeatClick } from "../../shared/lib/repeat-click";
import bandStyles from "../../shared/page-header/band.module.css";
import { usePendingResetToast } from "../../shared/notices/usePendingResetToast";
import { resetFailureOf } from "../../shared/sql/reset-failure.logic";
import { useForgetUnavailableFailure } from "../../shared/sql/useForgetUnavailableFailure";
import { type ResetFailure, resetNeedsConfirm } from "../../shared/store/pending-reset";
import { OTHER_TAB_RESET_MESSAGE } from "../../shared/lib/other-tab";
import { RESET_DIALOG_MARKS, RESET_DIALOG_TEST_IDS } from "../../shared/page-header/test-ids";
import { ResetConfirmKeyGuard } from "../../shared/page-header/ResetConfirmKeyGuard";
import { SQL_ONLY_RESET_MESSAGE } from "./messages.logic";
import type { SqlSession } from "./session.adapter";

/**
 * SQL だけの画面の「初期の状態に戻す」のボタン、「…」のメニューの項目、確認のダイアログと、戻せなかったかの状態。
 * 保存した SQL があるか、DB を変えたかもしれないときだけ、visible を true にする。実行している間は、ボタンと項目を押せなくする。
 * 確認の後に DB と保存した SQL を消し、入力欄を初期の SQL に戻す。押したボタンと項目は戻すと消えるので、戻せたときと、フォーカスを持つボタンが消えたときは onReset を呼んでフォーカスを移させる。
 * 戻せなかったときは failure にその理由を入れ、次に戻し始めるときに undefined に戻す。知らせの表示は呼んだ側が置く。
 */
export function useSqlReset({
  session,
  running,
  onReset,
  onPendingStart,
}: {
  session: SqlSession;
  running: boolean;
  onReset: () => void;
  /** 確認を出さない戻しを始めたときに呼ぶ。 */
  onPendingStart?: (() => void) | undefined;
}): {
  visible: boolean;
  failure: ResetFailure | undefined;
  button: ReactNode;
  menuItem: ActionMenuItem;
  dialog: ReactNode;
} {
  const hasSaved = useSyncExternalStore(session.hasSaved.subscribe, session.hasSaved.getSnapshot);
  const databaseChanged = useSyncExternalStore(
    session.databaseChanged.subscribe,
    session.databaseChanged.getSnapshot,
  );
  const [confirming, setConfirming] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [failure, setFailure] = useState<ResetFailure>();
  const moveFocus = useRef(false);
  const pending = session.pendingReset;
  const pendingState = useSyncExternalStore(pending.state.subscribe, pending.state.getSnapshot);
  const pendingFailed = useSyncExternalStore(pending.failed.subscribe, pending.failed.getSnapshot);
  const confirmRequested = useSyncExternalStore(
    pending.confirmRequested.subscribe,
    pending.confirmRequested.getSnapshot,
  );
  useForgetUnavailableFailure(session.status, failure ?? pendingFailed, () => {
    setFailure(undefined);
    pending.failed.set(undefined);
  });
  usePendingResetToast({
    pending: pendingState === "pending",
    undo: pending.undo,
    expire: () => void pending.commit(),
  });
  const dialogOpen = confirming || confirmRequested;
  const closeDialog = () => {
    setConfirming(false);
    pending.confirmRequested.set(false);
  };

  // constraint: <dialog> が閉じた後の描画で移す。開いている間は、ページの外が inert でフォーカスを受けない
  const focusPage = useEffectEvent(onReset);
  useEffect(() => {
    if (!moveFocus.current || dialogOpen) return;
    moveFocus.current = false;
    focusPage();
  }, [dialogOpen]);

  const otherTabSaved = useSyncExternalStore(
    session.otherTabSaved.subscribe,
    session.otherTabSaved.getSnapshot,
  );
  // constraint: 戻し終えるまで確認のダイアログを閉じない。戻せなかったときは、<dialog> がフォーカスを開いた元へ戻す
  const reset = () => {
    setResetting(true);
    let askAgain = false;
    setFailure(undefined);
    pending.failed.set(undefined);
    session
      .reset(otherTabSaved ? { discardOtherTabs: true } : {})
      .then(() => {
        moveFocus.current = true;
      })
      .catch((error: unknown) => {
        // constraint: 確認を開いた後に別のタブが保存したときは、閉じずに文を足して、もう一度確認する
        if (error === resetNeedsConfirm) {
          askAgain = true;
          return;
        }
        console.error("初期の状態に戻せない", error);
        setFailure(resetFailureOf(session.status));
      })
      .finally(() => {
        setResetting(false);
        if (!askAgain) closeDialog();
      });
  };
  // constraint: React は要素を DOM から外す前に ref の後始末を呼ぶので、外す直前にフォーカスがあったかをここで読める
  const followRemovedButton = (node: HTMLButtonElement | null) => {
    if (!node) return undefined;
    return () => {
      // constraint: 記事の側にフォーカスが移った後も、枠の activeElement はボタンのまま残る
      if (!document.hasFocus() || document.activeElement !== node) return;
      // constraint: ref は描画のたびに付け替わるので、DOM から外れたときだけ移す
      queueMicrotask(() => {
        if (!node.isConnected) onReset();
      });
    };
  };
  const open = () => {
    // constraint: DB を書き換えていなければ、消すのを遅らせて取り消せるようにする
    if (session.databaseWritten.getSnapshot() || session.inTransaction.getSnapshot()) {
      setConfirming(true);
      void session.checkOtherTab();
      return;
    }
    pending.start();
    onPendingStart?.();
    // constraint: 別のタブの保存があるときは、5 秒の「取り消す」を待たずに確認に替える
    void session.checkOtherTab().then((changed) => {
      if (!changed || pending.state.getSnapshot() !== "pending") return;
      pending.undo();
      setConfirming(true);
    });
  };

  return {
    visible: hasSaved || databaseChanged,
    failure: failure ?? pendingFailed,
    button: (
      <Button
        data-element="「初期の状態に戻す」ボタン"
        data-kind="操作"
        data-testid="playground-code-reset"
        disabled={running || pendingState !== "none"}
        onClick={open}
        ref={followRemovedButton}
        size="XS"
        variant="secondary"
      >
        初期の状態に戻す
      </Button>
    ),
    menuItem: {
      id: "reset",
      label: "初期の状態に戻す",
      onSelect: open,
      isDanger: true,
      isDisabled: running || pendingState !== "none",
      mark: { "data-element": "メニューの「初期の状態に戻す」", "data-kind": "操作" },
      testId: "playground-code-menu-reset",
    },
    dialog: (
      <ResetConfirmKeyGuard>
        <ConfirmDialog
          confirmLabel="初期の状態に戻す"
          isConfirming={resetting}
          isOpen={dialogOpen}
          onCancel={closeDialog}
          onConfirm={(event?: { detail: number }) => {
            if (!isRepeatClick(event)) reset();
          }}
          marks={RESET_DIALOG_MARKS}
          testIds={RESET_DIALOG_TEST_IDS}
          title="初期の状態に戻しますか"
        >
          <span className={bandStyles["dialogBody"]}>
            <span>{SQL_ONLY_RESET_MESSAGE}</span>
            {otherTabSaved && <span>{OTHER_TAB_RESET_MESSAGE}</span>}
            <span className={bandStyles["danger"]}>この操作は取り消せません。</span>
          </span>
        </ConfirmDialog>
      </ResetConfirmKeyGuard>
    ),
  };
}
