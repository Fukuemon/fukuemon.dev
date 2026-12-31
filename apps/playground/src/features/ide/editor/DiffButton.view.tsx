import { Button } from "@fukuemon/ui";

import styles from "./DiffButton.module.css";

/** 消えた行を並べて出すかを切り替える「差分」ボタン。 */
export function DiffButton({ pressed, onToggle }: { pressed: boolean; onToggle: () => void }) {
  return (
    <span className={styles["wrap"]}>
      <Button
        aria-pressed={pressed}
        data-element="「差分」ボタン"
        data-kind="操作"
        data-testid="playground-code-diff"
        onClick={onToggle}
        shape="narrow-pill"
        size="XS"
        variant="secondary"
      >
        <span className={styles["content"]}>
          <svg aria-hidden="true" className={styles["icon"]} viewBox="0 0 24 24">
            <path d="M12 4v9M7.5 8.5h9M7.5 18.5h9" />
          </svg>
          差分
        </span>
      </Button>
    </span>
  );
}
