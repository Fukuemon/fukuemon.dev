import styles from "./DiffButton.module.css";

/** 消えた行を並べて出すかを切り替える「差分」ボタン。 */
export function DiffButton({ pressed, onToggle }: { pressed: boolean; onToggle: () => void }) {
  return (
    <button
      aria-pressed={pressed}
      className={styles["button"]}
      data-element="「差分」ボタン"
      data-focus-ring="outer"
      data-kind="操作"
      data-testid="playground-code-diff"
      onClick={onToggle}
      type="button"
    >
      <svg aria-hidden="true" className={styles["icon"]} viewBox="0 0 24 24">
        <path d="M12 4v9M7.5 8.5h9M7.5 18.5h9" />
      </svg>
      差分
    </button>
  );
}
