import { ToastViewport } from "@fukuemon/ui";
import type { ReactNode } from "react";

import styles from "./ToastHost.module.css";

const TOAST_TEST_IDS = {
  toast: "playground-code-toast",
  close: "playground-code-toast-close",
};

/**
 * ペイン 1 つを包み、active のときだけ、ペインの操作の行の下に Toast の置き場を出す。
 * 1 つの画面で active にするのは 1 つだけにする。置き場の幅はペインの幅になるので、Toast は隣のペインとの罫をまたがない。
 */
export function ToastHost({ active = true, children }: { active?: boolean; children: ReactNode }) {
  return (
    <div className={styles["root"]}>
      {children}
      {active && (
        <div className={styles["anchor"]}>
          <ToastViewport testIds={TOAST_TEST_IDS} />
        </div>
      )}
    </div>
  );
}
