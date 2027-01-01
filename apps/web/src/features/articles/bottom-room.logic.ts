/** 記事の下のバーが枠の下端を覆う高さの計算。 */

/** 画面の下端からの位置を測る値。単位は px */
export type DockMeasure = {
  /** バーを置く要素の、CSS の `bottom` の値 */
  offset: number;
  /** バーを置く要素の下端の、画面の上からの位置 */
  bottom: number;
  /** 表示しているバーと「保存」「実行」の行の、上端の画面の上からの位置 */
  tops: readonly number[];
};

/**
 * 画面の下端から、下のバーと「保存」「実行」の行の上端までの高さを返す。
 *
 * @param measure - バーを置く要素と行の位置
 * @returns 高さ。行を 1 つも表示していなければ 0
 * @example
 * roomHeight({ offset: 12, bottom: 832, tops: [774] }); // 70
 */
export const roomHeight = ({ offset, bottom, tops }: DockMeasure): number =>
  tops.length ? Math.max(0, Math.ceil(offset + bottom - Math.min(...tops))) : 0;

/**
 * 送る高さを決める。低い横向きは記事の余白を残すので 0 にする。
 *
 * @param measure - 測った位置
 * @param low - 低い横向きか
 * @returns 枠に送る高さ
 */
export const roomToSend = (measure: DockMeasure, low: boolean): number =>
  low ? 0 : roomHeight(measure);

/**
 * 記事が自分の余白を外してよいかを返す。高さを受け取ったと知らせない枠と、切り替える前の教材の知らせでは余白を残す。
 *
 * @param placedBy - 接続の後に、高さを受け取ったと知らせた枠の教材の ID
 * @param shown - 開いている教材の ID
 * @returns 余白を外してよければ true
 */
export const releasesRoom = (placedBy: string | undefined, shown: string): boolean =>
  placedBy === shown;
