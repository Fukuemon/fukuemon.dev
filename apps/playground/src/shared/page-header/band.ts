import styles from "./band.module.css";

/**
 * ヘッダと知らせの並びのクラス。狭い配置では、ページのヘッダを地の上に置き、面と罫を付けず、1 段に収める。
 * 広い配置では、ペインと同じ面の帯にし、下に罫を引く（apps/playground/DesignDoc.md）。
 */
export const BAND_CLASS = {
  narrow: {
    root: styles["narrowRoot"],
    header: styles["narrowHeader"],
    name: styles["narrowName"],
    actions: styles["narrowActions"],
    notices: styles["narrowNotices"],
  },
  wide: {
    root: styles["wideRoot"],
    header: styles["wideHeader"],
    name: styles["wideName"],
    actions: styles["wideActions"],
    notices: styles["wideNotices"],
  },
} as const;
