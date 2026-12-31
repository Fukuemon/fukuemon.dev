import styles from "./band.module.css";

/**
 * ヘッダの並びのクラス。狭い配置では、ページのヘッダを地の上に置き、面と罫を付けない。
 * 広い配置では、ペインと同じ面の帯にし、下に罫を引く（docs/screens/playground/playground-code.md）。
 */
export const BAND_CLASS = {
  narrow: { root: styles["narrowRoot"], header: styles["narrowHeader"] },
  wide: { root: styles["wideRoot"], header: styles["wideHeader"] },
} as const;
