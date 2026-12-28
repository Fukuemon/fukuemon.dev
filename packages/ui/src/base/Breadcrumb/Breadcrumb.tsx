import type { ElementMark } from "../element-mark";
import styles from "./Breadcrumb.module.css";

/** パンくずリストの 1 段。 */
export type BreadcrumbItem = {
  label: string;
  href: string;
  /** 項目の `data-testid`。 */
  testId?: string;
  /** 項目の構成要素の目印。 */
  mark?: ElementMark | undefined;
};

/** Breadcrumb の props。items の末尾は現在のページとして、リンクにせずに描く。 */
export type BreadcrumbProps = {
  /** 上の階層から順に並べる。最後の項目は今のページで、リンクにせず `aria-current="page"` を付ける。 */
  items: readonly BreadcrumbItem[];
  /** `<nav>` に付ける `data-testid`。 */
  testId?: string;
  /** `<nav>` に付ける構成要素の目印。 */
  mark?: ElementMark | undefined;
};

/**
 * 今のページの位置を示すパンくずリスト。DADS のパンくずリストを元にする。hover で、リンクの箱の下に筆の線を左から引く。
 * リンクは、押せる領域を 44 px にするため、文中のリンクの `Link` を使わずに `<a>` で描く。
 *
 * @param props - 上の階層から順の項目
 * @returns 段の一覧を持つ `<nav>` 要素。items が空でも、空の一覧を持つ `<nav>` を描く
 * @example
 * ```tsx
 * <Breadcrumb items={[{ label: "記事", href: "/articles" }, { label: title, href }]} />
 * ```
 */
export function Breadcrumb({ items, testId, mark }: BreadcrumbProps) {
  return (
    <nav aria-label="パンくずリスト" data-testid={testId} {...mark}>
      <ol className={styles["list"]}>
        {items.map((item, index) => {
          const isCurrent = index === items.length - 1;
          return (
            <li className={styles["item"]} key={item.href}>
              {isCurrent ? (
                <span
                  aria-current="page"
                  className={styles["current"]}
                  data-testid={item.testId}
                  {...item.mark}
                >
                  {item.label}
                </span>
              ) : (
                <>
                  <a
                    className={styles["link"]}
                    data-focus-ring="outer"
                    data-testid={item.testId}
                    href={item.href}
                    {...item.mark}
                  >
                    {item.label}
                  </a>
                  <svg
                    aria-hidden="true"
                    className={styles["separator"]}
                    height="16"
                    viewBox="0 0 16 16"
                    width="16"
                  >
                    <path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                  </svg>
                </>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
