import type { ComponentPropsWithRef } from "react";

import { StatusBadge } from "../StatusBadge/StatusBadge";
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
  /** カードの下端に並べる技術の名前。ロゴは出さない。 */
  technologies?: readonly string[] | undefined;
};

/**
 * 一覧から別の画面を開く、枠のあるカード。カードの全体を 1 つの `<a>` にし、中に題、説明、技術の名前を置く。
 * hover で面を surface-subtle にし、題に Link と同じ 2px の罫を左から引く。罫は題の文字の幅で出す。
 * ハイコントラストでは面の色と背景で描く罫が消えるので、枠を CanvasText にし、hover は題の 2px の下線で表す。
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
      <span className={styles["title"]}>
        <span className={styles["titleText"]}>{title}</span>
      </span>
      <span className={styles["description"]}>{description}</span>
      {technologies.length > 0 && (
        <span className={styles["technologies"]}>
          <span className={styles["srOnly"]}>使う技術:</span>
          {technologies.map((technology) => (
            <StatusBadge key={technology} label={technology} />
          ))}
        </span>
      )}
    </a>
  );
}
