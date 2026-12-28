import type { ComponentPropsWithRef } from "react";

import styles from "./LinkCard.module.css";

/** 全体が 1 つのリンクになるカードの props。 */
export type LinkCardProps = Omit<
  ComponentPropsWithRef<"a">,
  "className" | "style" | "children" | "title"
> & {
  href: string;
  /** カードの題。読み上げの名前は、題、説明、技術の名前の順につながる。 */
  title: string;
  /** 題の下に置く 1〜2 文の説明。 */
  description: string;
  /** 題の右に並べる技術の名前。ロゴは出さない。 */
  technologies?: readonly string[] | undefined;
};

/**
 * 一覧から別の画面を開く、枠のあるカード。カードの全体を 1 つの `<a>` にし、中に題、説明、技術の名前を置く。
 * 技術の名前は題の右に文字だけで並べ、入りきらないときは題の下へ折り返す。
 * hover で枠を link の色にする。
 * ハイコントラストでは枠の色の違いが消えるので、枠を CanvasText にし、hover は題の 2px の下線で表す。
 * JavaScript なしで動く `<a>` だけを出す。
 *
 * @param props - 行き先、題、説明、技術の名前
 * @returns 題と説明を持つ `<a>` 要素。technologies が空なら、技術の名前の並びを描かない
 * @example
 * ```tsx
 * <LinkCard href="/playground" title="プレイグラウンド" description="ブラウザでコードを動かします。" technologies={["React"]} />
 * ```
 */
export function LinkCard({ title, description, technologies = [], ...props }: LinkCardProps) {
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
