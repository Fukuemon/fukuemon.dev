import styles from "./band.module.css";

/**
 * 帯の右端に置く、記事のコードの画面を閉じるボタン。
 *
 * @param props - 押されたときの操作
 * @returns 「✕」だけを描く 44×44px の `<button>` 要素
 */
export function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      aria-label="コードの画面を閉じる"
      className={styles["close"]}
      data-element="ツールバーの「✕」"
      data-focus-ring="inset"
      data-kind="操作"
      data-testid="playground-code-close-pane"
      onClick={onClick}
      type="button"
    >
      <svg aria-hidden="true" height="20" viewBox="0 0 20 20" width="20">
        <path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
    </button>
  );
}
