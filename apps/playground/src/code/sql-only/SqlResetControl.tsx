import { ConfirmDialog } from "@fukuemon/ui";
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { RESET_DIALOG_TEST_IDS, SQL_ONLY_RESET_MESSAGE } from "../messages";
import type { SqlSession } from "./session";

/**
 * SQL だけの画面の「初期の状態に戻す」の状態と確認のダイアログ。保存した SQL があるか、DB を変えたかもしれないときだけ、visible を true にする。
 * 確認の後に DB と保存した SQL を消し、入力欄を初期の SQL に戻す。押したボタンは戻すと消えるので、focusAfterReset を true にして開いたときは、onReset を呼んでフォーカスを移させる。
 * 戻せたかどうかは onResult で知らせ、知らせの表示は呼んだ側が置く。
 */
export function useSqlReset({
  session,
  onReset,
  onResult,
}: {
  session: SqlSession;
  onReset: () => void;
  onResult: (failed: boolean) => void;
}): { visible: boolean; open: (focusAfterReset: boolean) => void; dialog: ReactNode } {
  const hasSaved = useSyncExternalStore(session.hasSaved.subscribe, session.hasSaved.getSnapshot);
  const databaseChanged = useSyncExternalStore(
    session.databaseChanged.subscribe,
    session.databaseChanged.getSnapshot,
  );
  const [confirming, setConfirming] = useState(false);
  const [resetting, setResetting] = useState(false);
  const focusAfterReset = useRef(false);
  const moveFocus = useRef(false);

  // constraint: <dialog> が閉じた後の描画で移す。開いている間は、ページの外が inert でフォーカスを受けない
  const focusPage = useEffectEvent(onReset);
  useEffect(() => {
    if (!moveFocus.current || confirming) return;
    moveFocus.current = false;
    focusPage();
  }, [confirming]);

  // constraint: 戻し終えるまで確認のダイアログを閉じない。戻せなかったときは、<dialog> がフォーカスを開いた元へ戻す
  const reset = () => {
    setResetting(true);
    onResult(false);
    session
      .reset()
      .then(() => {
        moveFocus.current = focusAfterReset.current;
      })
      .catch((error: unknown) => {
        console.error("初期の状態に戻せない", error);
        onResult(true);
      })
      .finally(() => {
        setResetting(false);
        setConfirming(false);
      });
  };

  return {
    visible: hasSaved || databaseChanged,
    open: (focus) => {
      focusAfterReset.current = focus;
      setConfirming(true);
    },
    dialog: (
      <ConfirmDialog
        confirmLabel="初期の状態に戻す"
        isConfirming={resetting}
        isOpen={confirming}
        onCancel={() => setConfirming(false)}
        onConfirm={reset}
        testIds={RESET_DIALOG_TEST_IDS}
        title="初期の状態に戻しますか"
      >
        <span className="flex flex-col gap-2">
          <span>{SQL_ONLY_RESET_MESSAGE}</span>
          <span className="text-danger">この操作は取り消せません。</span>
        </span>
      </ConfirmDialog>
    ),
  };
}
