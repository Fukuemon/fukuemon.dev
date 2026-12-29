import styles from "./SaveStatus.module.css";

/** 状態の行の保存の状態。保存を待つ変更があるときは、太字と丸にする。 */
export function SaveStatus({ label, pending }: { label: string; pending: boolean }) {
  return (
    <span
      className={styles["root"]}
      data-element="保存の状態"
      data-pending={pending || undefined}
      data-testid="playground-code-save-status"
    >
      {label}
    </span>
  );
}
