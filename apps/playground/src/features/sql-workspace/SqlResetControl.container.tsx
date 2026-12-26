import { type ActionMenuItem, Button, ConfirmDialog } from "@fukuemon/ui";
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import bandStyles from "../../shared/page-header/band.module.css";
import { RESET_DIALOG_MARKS, RESET_DIALOG_TEST_IDS } from "../../shared/page-header/test-ids";
import { SQL_ONLY_RESET_MESSAGE } from "./messages.logic";
import type { SqlSession } from "./session.adapter";

/**
 * SQL だけの画面の「初期の状態に戻す」のボタン、「…」のメニューの項目、確認のダイアログと、戻せなかったかの状態。
 * 保存した SQL があるか、DB を変えたかもしれないときだけ、visible を true にする。実行している間は、ボタンと項目を押せなくする。
 * 確認の後に DB と保存した SQL を消し、入力欄を初期の SQL に戻す。押したボタンと項目は戻すと消えるので、戻せたときは onReset を呼んでフォーカスを移させる。
 * 戻せなかったときは failed を true にし、次に戻し始めるときに false に戻す。知らせの表示は呼んだ側が置く。
 */
export function useSqlReset({
  session,
  running,
  onReset,
}: {
  session: SqlSession;
  running: boolean;
  onReset: () => void;
}): {
  visible: boolean;
  failed: boolean;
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
  const [failed, setFailed] = useState(false);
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
    setFailed(false);
    session
      .reset()
      .then(() => {
        moveFocus.current = true;
      })
      .catch((error: unknown) => {
        console.error("初期の状態に戻せない", error);
        setFailed(true);
      })
      .finally(() => {
        setResetting(false);
        setConfirming(false);
      });
  };
  const open = () => setConfirming(true);

  return {
    visible: hasSaved || databaseChanged,
    failed,
    button: (
      <Button
        data-element="「初期の状態に戻す」ボタン"
        data-kind="操作"
        data-testid="playground-code-reset"
        disabled={running}
        onClick={open}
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
      isDisabled: running,
      mark: { "data-element": "メニューの「初期の状態に戻す」", "data-kind": "操作" },
      testId: "playground-code-menu-reset",
    },
    dialog: (
      <ConfirmDialog
        confirmLabel="初期の状態に戻す"
        isConfirming={resetting}
        isOpen={confirming}
        onCancel={() => setConfirming(false)}
        onConfirm={reset}
        marks={RESET_DIALOG_MARKS}
        testIds={RESET_DIALOG_TEST_IDS}
        title="初期の状態に戻しますか"
      >
        <span className={bandStyles["dialogBody"]}>
          <span>{SQL_ONLY_RESET_MESSAGE}</span>
          <span className={bandStyles["danger"]}>この操作は取り消せません。</span>
        </span>
      </ConfirmDialog>
    ),
  };
}
