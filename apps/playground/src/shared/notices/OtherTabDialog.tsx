import { Button, Dialog } from "@fukuemon/ui";
import { useEffect, useRef } from "react";

import {
  DECIDE_LATER_LABEL,
  KEEP_MINE_LABEL,
  LOAD_OTHER_LABEL,
  OTHER_TAB_DIALOG_MESSAGE,
  OTHER_TAB_DIALOG_TITLE,
} from "../lib/other-tab";
import styles from "./OtherTabDialog.module.css";

/**
 * 別のタブが保存した後に、残すほうを選ぶダイアログ。開くと、何も消さない「あとで決める」にフォーカスを当てる。
 * Esc のキー、閉じるボタン、背景のクリックは「あとで決める」と同じである。
 */
export function OtherTabDialog({
  isOpen,
  onKeepMine,
  onLoadOther,
  onClose,
}: {
  isOpen: boolean;
  /** このタブの中身で、保存してあるレコードを置き換える。 */
  onKeepMine: () => void;
  /** このタブの変更を捨てて、ページを読み込み直す。 */
  onLoadOther: () => void;
  onClose: () => void;
}) {
  const laterRef = useRef<HTMLButtonElement>(null);

  // constraint: 子の Dialog の effect が showModal で開いた後に動くので、開いたときの既定のフォーカスを上書きできる
  useEffect(() => {
    if (isOpen) laterRef.current?.focus();
  }, [isOpen]);

  return (
    <Dialog
      footer={
        <div className={styles["actions"]}>
          <Button
            data-testid="playground-code-other-tab-keep"
            onClick={onKeepMine}
            variant="danger"
          >
            {KEEP_MINE_LABEL}
          </Button>
          <Button
            data-testid="playground-code-other-tab-load"
            onClick={onLoadOther}
            variant="danger"
          >
            {LOAD_OTHER_LABEL}
          </Button>
          <Button
            data-testid="playground-code-other-tab-later"
            onClick={onClose}
            ref={laterRef}
            variant="secondary"
          >
            {DECIDE_LATER_LABEL}
          </Button>
        </div>
      }
      isOpen={isOpen}
      onClose={onClose}
      testId="playground-code-other-tab-dialog"
      title={OTHER_TAB_DIALOG_TITLE}
    >
      {OTHER_TAB_DIALOG_MESSAGE}
    </Dialog>
  );
}
