import { Button } from "@fukuemon/ui";

import styles from "./SaveButton.module.css";

/** 「保存」ボタン。右上に、保存待ちと失敗の間は丸印を、手動の保存の直後は完了の印を出す。 */
export function SaveButton({
  onSave,
  pending,
  failed,
  done,
}: {
  onSave: () => void;
  pending: boolean;
  failed: boolean;
  done: boolean;
}) {
  return (
    <span className={styles["root"]} data-failed={failed || undefined}>
      <Button
        data-element="「保存」ボタン"
        data-kind="操作"
        data-testid="playground-code-save"
        onClick={onSave}
        size="XS"
        variant="secondary"
      >
        保存
      </Button>
      {pending || failed ? (
        <span aria-hidden="true" className={styles["dot"]} data-testid="playground-code-save-dot" />
      ) : (
        done && (
          <svg
            aria-hidden="true"
            className={styles["done"]}
            data-testid="playground-code-save-done"
            height="12"
            viewBox="0 0 16 16"
            width="12"
          >
            <path
              d="M3.5 8.5l3 3 6-7"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2.5"
            />
          </svg>
        )
      )}
    </span>
  );
}
