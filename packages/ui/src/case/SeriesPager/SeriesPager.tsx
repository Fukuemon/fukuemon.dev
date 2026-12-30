import { clsx } from "clsx";

import { Link } from "../../base/Link/Link";
import type { ElementMark } from "../../base/element-mark";
import styles from "./SeriesPager.module.css";

/** シリーズの中の隣の記事。 */
export type SeriesPagerLink = {
  title: string;
  href: string;
};

/** SeriesPager の props。prev と next は、隣の記事があるときだけ渡す。 */
export type SeriesPagerProps = {
  /** シリーズの名前。`<nav>` の名前を「シリーズ <名前>」にする。 */
  series: string;
  /** シリーズのページの行き先。渡すと、見える位置表示の中のシリーズの名前をリンクにする。 */
  seriesHref?: string | undefined;
  /** 今の記事がシリーズの何本目か。1 から数える。 */
  position: number;
  total: number;
  /** 前の記事。無ければ前の側を描かない。 */
  prev?: SeriesPagerLink | undefined;
  /** 次の記事。無ければ次の側を描かない。 */
  next?: SeriesPagerLink | undefined;
  /** ナビゲーション全体、位置表示、シリーズのページへのリンク、前の記事、次の記事の `data-testid`。 */
  testIds?:
    | { root?: string; progress?: string; seriesLink?: string; prev?: string; next?: string }
    | undefined;
  /** ナビゲーション全体、位置表示、シリーズのページへのリンク、前の記事、次の記事の構成要素の目印。 */
  marks?:
    | {
        root?: ElementMark;
        progress?: ElementMark;
        seriesLink?: ElementMark;
        prev?: ElementMark;
        next?: ElementMark;
      }
    | undefined;
};

/**
 * シリーズの中の位置と、前と次の記事へのリンク。seriesHref を渡すと、シリーズの名前をシリーズのページへのリンクにする。hover で、記事の題の下に 2px の罫を行ごとに引く。罫は題の下線に重なるので、下線が太くなる形に見える。
 * 広い画面では前を左、次を右に並べ、前が無くても次は右に置く。
 *
 * @param props - シリーズの名前、今の位置と、前後の記事
 * @returns 位置と前後のリンクを持つ `<nav>` 要素。prev と next の両方が無いときは、リンクの行を描かない
 * @example
 * ```tsx
 * <SeriesPager series="入門" position={2} total={3} prev={{ title: "1 本目", href: "/articles/intro/1" }} />
 * ```
 */
export function SeriesPager({
  series,
  seriesHref,
  position,
  total,
  prev,
  next,
  testIds,
  marks,
}: SeriesPagerProps) {
  return (
    <nav
      aria-label={`シリーズ ${series}`}
      className={styles["root"]}
      data-testid={testIds?.root}
      {...marks?.root}
    >
      <p className={styles["progress"]} data-testid={testIds?.progress} {...marks?.progress}>
        シリーズ「
        {seriesHref === undefined ? (
          series
        ) : (
          <Link href={seriesHref} data-testid={testIds?.seriesLink} {...marks?.seriesLink}>
            {series}
          </Link>
        )}
        」 <span aria-hidden="true">{`${position} / ${total}`}</span>
        <span className={styles["srOnly"]}>{`${total} 本のうち ${position} 本目`}</span>
      </p>
      {(prev || next) && (
        <div className={styles["links"]}>
          {prev && (
            <a
              className={styles["link"]}
              data-focus-ring="outer"
              data-testid={testIds?.prev}
              href={prev.href}
              rel="prev"
              {...marks?.prev}
            >
              <span className={styles["caption"]}>前の記事</span>
              <span className={styles["title"]}>
                <span className={styles["titleText"]}>{prev.title}</span>
              </span>
            </a>
          )}
          {next && (
            <a
              className={clsx(styles["link"], styles["next"])}
              data-focus-ring="outer"
              data-testid={testIds?.next}
              href={next.href}
              rel="next"
              {...marks?.next}
            >
              <span className={styles["caption"]}>次の記事</span>
              <span className={styles["title"]}>
                <span className={styles["titleText"]}>{next.title}</span>
              </span>
            </a>
          )}
        </div>
      )}
    </nav>
  );
}
