import { clsx } from "clsx";
import type { ComponentPropsWithRef } from "react";

import styles from "./Link.module.css";

/** リンクの props。`className` と `style` は受け付けない。 */
export type LinkProps = Omit<ComponentPropsWithRef<"a">, "className" | "style"> & {
  href: string;
  /** true のときは新しいタブで開き、そのことを名前に足して読み上げる。 */
  isExternal?: boolean;
  /** true のときは、シリーズの詳細の記事の題のように文中に置かないリンクの形にし、左右を空けない。 */
  isStandalone?: boolean;
  /** true のときは、押せる領域を 44×44 CSS px 以上に広げる。文中では行の高さが崩れるので、`isStandalone` と一緒に使う。 */
  isLargeTarget?: boolean;
};

/**
 * 内部と外部のリンク。下線を引き、hover で下線の下に 2px の罫を左から引く。文中のリンクが折り返したときは行ごとに引く。文中に置かないリンクを flex の子にして折り返したときは、最後の行の下にだけ引く。内部のリンクは link、外部のリンクは link-external の色にする。訪問済みのリンクは色で分けない。
 * フォーカスの表示は外へ 4px 広がるので、文中では左右に 6px を空け、前後の文字に重ねない。文中に置かないリンクでは空けず、見出しや帯と左端をそろえる。
 * 押せる領域を広げるときは、下線と罫を中の文字の span に付ける。リンクの箱に付けると、罫が箱の下端に出て下線から離れるためである。
 * JavaScript なしで動く `<a>` だけを出す。
 *
 * @param props - 行き先、リンクの形と、標準の a の属性
 * @returns `<a>` 要素。isExternal のときは、末尾に読み上げだけの「（新しいタブで開く）」を足す
 * @example
 * ```tsx
 * <Link href="https://example.com" isExternal>資料</Link>
 * ```
 */
export function Link({
  isExternal = false,
  isStandalone = false,
  isLargeTarget = false,
  children,
  ...props
}: LinkProps) {
  return (
    <a
      {...props}
      className={clsx(
        styles["root"],
        isLargeTarget ? styles["largeTarget"] : styles["rule"],
        isStandalone && styles["standalone"],
        isExternal ? styles["external"] : styles["internal"],
      )}
      data-focus-ring="outer"
      rel={isExternal ? "noopener noreferrer" : props.rel}
      target={isExternal ? "_blank" : props.target}
    >
      {isLargeTarget ? <span className={styles["rule"]}>{children}</span> : children}
      {isExternal && <span className={styles["srOnly"]}>（新しいタブで開く）</span>}
    </a>
  );
}
