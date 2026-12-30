import type { ComponentPropsWithRef } from "react";

import styles from "./LinkRow.module.css";

/** 全体が 1 つのリンクになる行の props。 */
export type LinkRowProps = Omit<
  ComponentPropsWithRef<"a">,
  "className" | "style" | "children" | "title"
> & {
  href: string;
  /** 行の名前。読み上げの名前は、名前、説明、技術の名前の順につながる。 */
  title: string;
  /** 名前の下に置く 1〜2 文の説明。 */
  description: string;
  /** 名前の右に並べる技術の名前。ロゴは出さない。 */
  technologies?: readonly string[] | undefined;
};

/**
 * 一覧から別の画面を開く、下の罫で区切る行。行の全体を 1 つの `<a>` にし、中に名前、説明、技術の名前を置く。
 * 技術の名前は名前の右に文字だけで並べ、入りきらないときは名前の下へ折り返す。
 * 名前を link の色にし、hover で名前に 2px の下線を引く。
 * JavaScript なしで動く `<a>` だけを出す。
 *
 * @param props - 行き先、名前、説明、技術の名前
 * @returns 名前と説明を持つ `<a>` 要素。technologies が空なら、技術の名前の並びを描かない
 * @example
 * ```tsx
 * <LinkRow href="/playground" title="プレイグラウンド" description="ブラウザでコードを動かします。" technologies={["React"]} />
 * ```
 */
export function LinkRow({ title, description, technologies = [], ...props }: LinkRowProps) {
  return (
    <a {...props} className={styles["root"]} data-focus-ring="outer">
      <span className={styles["title"]}>{title}</span>
      <span className={styles["description"]}>{description}</span>
      {technologies.length > 0 && (
        <span className={styles["technologies"]}>
          <span className={styles["srOnly"]}>使う技術:</span>
          {technologies.map((technology) => (
            <span key={technology}>{technology}</span>
          ))}
        </span>
      )}
    </a>
  );
}
