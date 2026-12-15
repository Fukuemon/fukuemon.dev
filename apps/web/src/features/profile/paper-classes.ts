// 3 つの和紙のセクションが共有する、ふつうのページでの見た目のクラス。庭に置いたときの見た目は Profile.astro の CSS が決める。

/** セクションの枠。2 つ目からは上に罫を引く */
export const SECTION = "max-w-body border-t border-border py-8 first:border-t-0 first:pt-0";

/** セクションの見出し */
export const HEADING = "mb-2 font-heading font-semibold";

/** 一覧の行 */
export const ROW = "border-t border-border py-2";
