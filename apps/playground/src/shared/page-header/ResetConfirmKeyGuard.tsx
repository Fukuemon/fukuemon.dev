import type { KeyboardEvent, ReactNode } from "react";

import styles from "./ResetConfirmKeyGuard.module.css";
import { RESET_DIALOG_TEST_IDS } from "./test-ids";

// constraint: preventDefault を呼ぶと、ブラウザは Enter の keydown から click を起こさない
const blockHeldEnter = (event: KeyboardEvent) => {
  const { key, repeat, target } = event;
  if (key !== "Enter" || !repeat || !(target instanceof Element)) return;
  if (target.closest(`[data-testid="${RESET_DIALOG_TEST_IDS.confirm}"]`)) event.preventDefault();
};

/**
 * 「初期の状態に戻す」の確認を包み、確定のボタンで Enter を押し続けた分の確定を止める。
 * 確認の文が足された直後に、読む前の繰り返しで確定するのを防ぐ。1 回ずつ押した Enter と Space では確定する。
 */
export function ResetConfirmKeyGuard({ children }: { children: ReactNode }) {
  return (
    <div className={styles["root"]} onKeyDown={blockHeldEnter} role="presentation">
      {children}
    </div>
  );
}
