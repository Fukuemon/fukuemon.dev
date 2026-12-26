import { ToastViewport } from "@fukuemon/ui";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

import styles from "./ToastHost.module.css";

const TOAST_TEST_IDS = {
  toast: "playground-code-toast",
  close: "playground-code-toast-close",
};

const INSTALL_WARNING_SELECTOR = '[data-testid="playground-code-install-warning"]';
const TERMINAL_CURSOR_SELECTOR = ".xterm-helper-textarea";
const CURSOR_CLEARANCE_PX = 8;

/**
 * ペイン 1 つを包み、active のときだけ、ペインの操作の行の下に Toast の置き場を出す。
 * 1 つの画面で active にするのは 1 つだけにする。置き場の幅はペインの幅になるので、Toast は隣のペインとの罫をまたがない。
 * install の前の注意の Toast が端末の入力の行に重なるときだけ、出す時点で Toast の上端を入力の行の下端から 8px 下げる。
 */
export function ToastHost({ active = true, children }: { active?: boolean; children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const anchor = anchorRef.current;
    if (!active || !root || !anchor) {
      setShift(0);
      return;
    }

    let settledFor: Element | null = null;

    const measure = () => {
      const warning = anchor.querySelector(INSTALL_WARNING_SELECTOR);
      if (warning === null) {
        settledFor = null;
        setShift(0);
        return;
      }
      const cursor = root.querySelector(TERMINAL_CURSOR_SELECTOR);
      if (cursor === null) {
        settledFor = null;
        setShift(0);
        return;
      }
      const cursorRect = cursor.getBoundingClientRect();
      if (cursorRect.height <= 0 || cursorRect.top <= 0) {
        settledFor = null;
        setShift(0);
        return;
      }
      if (settledFor === warning) return;
      const toastRect = warning.getBoundingClientRect();
      if (toastRect.height <= 0) return;
      settledFor = warning;
      const rootRect = root.getBoundingClientRect();
      const maxBottom = Math.min(rootRect.bottom, window.innerHeight);
      // constraint: React の state は DOM に反映する前の値のことがあるので、矩形から引く量は DOM の translate から読む
      const applied = Number.parseFloat(anchor.style.translate.split(" ")[1] ?? "") || 0;
      const baseTop = toastRect.top - applied;
      const baseBottom = toastRect.bottom - applied;
      const overlaps = baseTop < cursorRect.bottom && baseBottom > cursorRect.top;
      const nextShift = Math.max(0, Math.ceil(cursorRect.bottom + CURSOR_CLEARANCE_PX - baseTop));
      setShift(overlaps && baseBottom + nextShift <= maxBottom ? nextShift : 0);
    };

    const remeasure = () => {
      settledFor = null;
      measure();
    };

    measure();
    const observer = new MutationObserver(measure);
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "hidden"],
    });
    window.addEventListener("resize", remeasure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", remeasure);
    };
  }, [active]);

  return (
    <div className={styles["root"]} ref={rootRef}>
      {children}
      {active && (
        <div
          className={styles["anchor"]}
          ref={anchorRef}
          style={shift === 0 ? undefined : { translate: `0 ${shift}px` }}
        >
          <ToastViewport avoidBottom={[TERMINAL_CURSOR_SELECTOR]} testIds={TOAST_TEST_IDS} />
        </div>
      )}
    </div>
  );
}
