import { clsx } from "clsx";

import styles from "./Loading.module.css";

/** Loading の props。進み具合の値は受け取らず、終わりの見えない待ちだけを表す。 */
export type LoadingProps = {
  /** 待っていることを表す文。印が止まっていても伝わるよう、必ず渡して画面に出す。 */
  label: string;
  /** compact は文を 13px にし、罫と文の間を 8px にする。コードを動かす画面の領域の中に使う（apps/playground/adr/dense-text-and-targets.md）。 */
  density?: "default" | "compact";
  /** false にすると、文を読み上げの対象にしない。同じ文を別の LiveRegion で読む画面で使う。 */
  isAnnounced?: boolean;
};

/**
 * 終わりの見えない待ちを示す、罫の印と文。薄い罫の上を、主の色の罫が左から伸びて右へ抜ける。DADS のプログレスインジケーターを元にする。
 * 文は `<output>`（暗黙の `role="status"`）に入れ、読み上げの対象にする。isAnnounced が false のときは `<div>` にする。
 *
 * @param props - 待っていることを表す文と密度
 * @returns 印と文を持つ `<output>` 要素か `<div>` 要素
 * @example
 * ```tsx
 * <Loading label="読み込んでいます" />
 * ```
 */
export function Loading({ label, density = "default", isAnnounced = true }: LoadingProps) {
  const Root = isAnnounced ? "output" : "div";
  return (
    <Root className={clsx(styles["root"], density === "compact" && styles["compact"])}>
      <span aria-hidden="true" className={styles["mark"]} />
      {label}
    </Root>
  );
}
