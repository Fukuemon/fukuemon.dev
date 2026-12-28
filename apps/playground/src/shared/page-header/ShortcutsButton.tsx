import styles from "./ShortcutsDialog.module.css";

/** 下端の状態の行に置く、「キーの一覧」を開くボタン。 */
export function ShortcutsButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      aria-haspopup="dialog"
      className={styles["button"]}
      data-element="キーの一覧"
      data-focus-ring="inset"
      data-kind="操作"
      data-testid="playground-code-shortcuts"
      onClick={onClick}
      type="button"
    >
      キーの一覧
    </button>
  );
}
