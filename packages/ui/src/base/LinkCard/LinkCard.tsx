import type { ComponentPropsWithRef } from "react";

import { StatusBadge } from "../StatusBadge/StatusBadge";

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
  technologies?: readonly string[];
};

/**
 * 一覧から別の画面を開く、枠のあるカード。カードの全体を 1 つの `<a>` にし、中に題、説明、技術の名前を置く。
 * hover で面を surface-subtle にし、題に Link と同じ 2px の罫を左から引く。罫は題の文字の幅で出す。
 * ハイコントラストでは面の色と背景で描く罫が消えるので、枠を CanvasText にし、hover は題の 2px の下線で表す。
 * JavaScript なしで動く `<a>` だけを出す。
 */
export function LinkCard({ title, description, technologies = [], ...props }: LinkCardProps) {
  return (
    <a
      {...props}
      className="group flex h-full min-h-11 min-w-0 flex-col gap-2 rounded-control border border-border-field bg-surface p-4 text-body text-text transition-colors hover:bg-surface-subtle focus-visible:focus-ring forced-frame"
    >
      <span className="block font-bold text-link">
        <span className="link-rule forced-colors:group-hover:underline forced-colors:decoration-2 forced-colors:underline-offset-4">
          {title}
        </span>
      </span>
      <span className="block text-text-secondary">{description}</span>
      {technologies.length > 0 && (
        <span className="mt-auto flex flex-wrap gap-1">
          <span className="sr-only">使う技術:</span>
          {technologies.map((technology) => (
            <StatusBadge key={technology} label={technology} />
          ))}
        </span>
      )}
    </a>
  );
}
