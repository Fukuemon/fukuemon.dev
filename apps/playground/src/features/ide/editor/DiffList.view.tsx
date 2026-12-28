import type { DiffRow } from "../../../shared/lib/line-diff.logic";
import { rowSentence } from "./diff-text.logic";
import styles from "./EditorPane.module.css";

/** 追加、変更、削除した行の、読み上げだけの一覧。エディタの左端の印は読み上げられないので、ここで伝える。 */
export function DiffList({ rows }: { rows: readonly DiffRow[] }) {
  if (rows.length === 0) return null;
  // constraint: 行には識別子が無いので、中身と、同じ中身が何度目かで key にする
  const seen = new Map<string, number>();
  const items = rows.map((row) => {
    const sentence = rowSentence(row);
    const count = (seen.get(sentence) ?? 0) + 1;
    seen.set(sentence, count);
    return { key: `${count}:${sentence}`, sentence };
  });
  return (
    <ul aria-label="元のコードとの差分" className={styles["srOnly"]}>
      {items.map(({ key, sentence }) => (
        <li key={key}>{sentence}</li>
      ))}
    </ul>
  );
}
