import { clsx } from "clsx";

/** シリーズの中の隣の記事。 */
export type SeriesPagerLink = {
  title: string;
  href: string;
};

export type SeriesPagerProps = {
  /** シリーズの名前。`<nav>` の名前を「シリーズ <名前>」にする。 */
  series: string;
  /** 今の記事がシリーズの何本目か。1 から数える。 */
  position: number;
  total: number;
  /** 前の記事。無ければ前の側を描かない。 */
  prev?: SeriesPagerLink;
  /** 次の記事。無ければ次の側を描かない。 */
  next?: SeriesPagerLink;
  /** ナビゲーション全体、位置表示、前の記事、次の記事の `data-testid`。 */
  testIds?: { root?: string; progress?: string; prev?: string; next?: string };
};

const linkClassName =
  "flex min-h-11 flex-col gap-1 border-t border-border px-2 py-4 hover:bg-surface-subtle focus-visible:focus-ring";

/**
 * シリーズの中の位置と、前と次の記事へのリンク。hover で、記事の題の下に 2px の罫を行ごとに引く。罫は題の下線に重なるので、下線が太くなる形に見える。
 * 広い画面では前を左、次を右に並べ、前が無くても次は右に置く。
 */
export function SeriesPager({ series, position, total, prev, next, testIds }: SeriesPagerProps) {
  return (
    <nav
      aria-label={`シリーズ ${series}`}
      className="flex flex-col gap-4"
      data-testid={testIds?.root}
    >
      <p className="text-caption text-text-secondary" data-testid={testIds?.progress}>
        シリーズ「{series}」 <span aria-hidden="true">{`${position} / ${total}`}</span>
        <span className="sr-only">{`${total} 本のうち ${position} 本目`}</span>
      </p>
      {(prev || next) && (
        <div className="grid gap-4 md:grid-cols-2">
          {prev && (
            <a className={linkClassName} data-testid={testIds?.prev} href={prev.href} rel="prev">
              <span className="text-caption text-text-secondary">前の記事</span>
              <span className="text-body-dense text-link underline underline-offset-4">
                <span className="link-rule">{prev.title}</span>
              </span>
            </a>
          )}
          {next && (
            <a
              className={clsx(linkClassName, "text-right md:col-start-2")}
              data-testid={testIds?.next}
              href={next.href}
              rel="next"
            >
              <span className="text-caption text-text-secondary">次の記事</span>
              <span className="text-body-dense text-link underline underline-offset-4">
                <span className="link-rule">{next.title}</span>
              </span>
            </a>
          )}
        </div>
      )}
    </nav>
  );
}
