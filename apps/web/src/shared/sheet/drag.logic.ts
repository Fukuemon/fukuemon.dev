/** 指の動きの向きと始点の判定。DOM を読まず、値を受けて値を返す。 */

/** 指がこれだけ動いた向きを、その操作の向きにする */
const DRAG_SLOP = 8;
/** 画面の左右の端からこの幅の中で始まる左右の動きは、端末の「戻る」に譲る */
const EDGE_WIDTH = 24;
/** 指の動きの向き */
export type Axis = "x" | "y";

/**
 * 指の動きの向きを返す。8px 動くまでは決めない。
 *
 * @param dx - 始点からの横の動き
 * @param dy - 始点からの縦の動き
 * @returns 向き。まだ決まらないときは undefined
 * @example
 * dragAxis(10, 2); // => "x"
 */
export function dragAxis(dx: number, dy: number): Axis | undefined {
  if (Math.hypot(dx, dy) < DRAG_SLOP) return undefined;
  return Math.abs(dx) > Math.abs(dy) ? "x" : "y";
}

/**
 * 左右の端の近くで始まったかを返す。
 *
 * @param x - 始点の横の位置
 * @param width - 画面の幅
 * @returns 端から 24px 以内か
 * @example
 * startsAtEdge(10, 390); // => true
 */
export const startsAtEdge = (x: number, width: number): boolean =>
  x <= EDGE_WIDTH || x >= width - EDGE_WIDTH;
