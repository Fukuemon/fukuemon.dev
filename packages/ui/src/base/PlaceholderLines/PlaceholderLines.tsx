import styles from "./PlaceholderLines.module.css";

/** PlaceholderLines の props。 */
export type PlaceholderLinesProps = {
  /** 出す線の本数。 */
  count: number;
};

/**
 * 中身が届くまでの白い所に出す、動かない仮の線。飾りなので、読み上げない。
 *
 * @param props - 線の本数
 * @returns 線を並べた要素
 * @example
 * ```tsx
 * <PlaceholderLines count={6} />
 * ```
 */
export function PlaceholderLines({ count }: PlaceholderLinesProps) {
  return (
    <div aria-hidden="true" className={styles["root"]} data-placeholder-lines>
      {Array.from({ length: count }, (_, index) => (
        <span className={styles["line"]} key={index} />
      ))}
    </div>
  );
}
