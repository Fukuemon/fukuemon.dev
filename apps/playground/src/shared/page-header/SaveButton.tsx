import { Button } from "@fukuemon/ui";
import { useId } from "react";

import styles from "./SaveButton.module.css";

/** 「保存」ボタン。幅 374px 以下と、compact を渡した幅 48rem 未満では印だけを見せ、名前は「保存」のままにする。右上に、保存待ちと失敗の間は丸印を、手動の保存の直後は完了の印を出す。 */
export function SaveButton({
  onSave,
  pending,
  failed,
  done,
  status,
  compact = false,
}: {
  onSave: () => void;
  pending: boolean;
  failed: boolean;
  done: boolean;
  /** 保存の状態の文。見せずに、ボタンの説明として読み上げる。 */
  status?: string | undefined;
  compact?: boolean | undefined;
}) {
  const statusId = useId();
  return (
    <span
      className={styles["root"]}
      data-compact={compact || undefined}
      data-failed={failed || undefined}
    >
      <Button
        aria-describedby={status === undefined ? undefined : statusId}
        data-element="「保存」ボタン"
        data-kind="操作"
        data-testid="playground-code-save"
        onClick={onSave}
        shape="narrow-pill"
        size="XS"
        variant="secondary"
      >
        <svg aria-hidden="true" className={styles["icon"]} viewBox="0 0 24 24">
          <path d="M4.5 6A1.5 1.5 0 0 1 6 4.5h10l3.5 3.5V18a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18zM8 4.5v4.7h7V4.5M7.8 19.5v-6h8.4v6" />
        </svg>
        <span className={styles["label"]}>保存</span>
      </Button>
      {status !== undefined && (
        <span data-sr-only id={statusId}>
          {status}
        </span>
      )}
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
