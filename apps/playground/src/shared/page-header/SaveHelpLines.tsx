import styles from "./SaveHelpLines.module.css";

/** 保存の状態のヘルプの説明。画面ごとの文を、1 項目ずつ並べる。 */
export function SaveHelpLines({ lines }: { lines: readonly string[] }) {
  return (
    <ul className={styles["list"]}>
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}
