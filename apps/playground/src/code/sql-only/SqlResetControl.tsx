import { Button, ConfirmDialog } from "@fukuemon/ui";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";

import { SQL_ONLY_RESET_MESSAGE } from "../messages";
import type { SqlSession } from "./session";

/**
 * 保存した SQL があるときだけ、「初期の状態に戻す」のボタンを出す。確認の後に保存した SQL と DB を消し、入力欄を初期の SQL に戻す。
 * 戻した後はボタンが消えるので、フォーカスは onReset を呼んだ側が移す。戻せたかどうかは onResult で知らせ、知らせの表示は呼んだ側が置く。
 */
export function SqlResetControl({
  session,
  disabled,
  onReset,
  onResult,
}: {
  session: SqlSession;
  disabled: boolean;
  onReset: () => void;
  onResult: (failed: boolean) => void;
}) {
  const hasSaved = useSyncExternalStore(session.hasSaved.subscribe, session.hasSaved.getSnapshot);
  const [confirming, setConfirming] = useState(false);
  const [resetting, setResetting] = useState(false);
  const moveFocus = useRef(false);

  // constraint: <dialog> が閉じた後の描画で移す。開いている間は、ページの外が inert でフォーカスを受けない
  const focusPage = useEffectEvent(onReset);
  useEffect(() => {
    if (!moveFocus.current || confirming) return;
    moveFocus.current = false;
    focusPage();
  }, [confirming]);

  // constraint: 戻し終えるまで確認のダイアログを閉じない。戻せなかったときは、<dialog> がフォーカスをボタンへ戻す
  const reset = () => {
    setResetting(true);
    onResult(false);
    session
      .reset()
      .then(() => {
        moveFocus.current = true;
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

  return (
    <>
      {hasSaved && (
        <div className="ml-auto">
          <Button
            data-testid="playground-code-reset"
            disabled={disabled}
            onClick={() => setConfirming(true)}
            size="XS"
            variant="secondary"
          >
            初期の状態に戻す
          </Button>
        </div>
      )}
      <ConfirmDialog
        confirmLabel="初期の状態に戻す"
        isConfirming={resetting}
        isOpen={confirming}
        onCancel={() => setConfirming(false)}
        onConfirm={reset}
        title="初期の状態に戻しますか"
      >
        <span className="flex flex-col gap-2">
          <span>{SQL_ONLY_RESET_MESSAGE}</span>
          <span className="text-danger">この操作は取り消せません。</span>
        </span>
      </ConfirmDialog>
    </>
  );
}
