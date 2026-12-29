/**
 * 面と下のバーを指で払う操作の計算。DOM を読まず、値を受けて値を返す。
 */
import type { SheetStop } from "./pane-size.logic";

/** 画面の高さが 500px 未満で、幅が 768px 未満の横向き */
export const LOW_NARROW = "(max-height: 499.98px) and (max-width: 47.98rem)";

/** 指がこれだけ動いた向きを、その操作の向きにする */
const DRAG_SLOP = 8;
/** 画面の左右の端からこの幅の中で始まる左右の動きは、端末の「戻る」に譲る */
const EDGE_WIDTH = 24;
/** 左右に払ったと扱う、指の動きの長さと速さ（px/秒） */
const SWIPE_DISTANCE = 48;
const SWIPE_VELOCITY = 550;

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

/**
 * 左右に払って移る向きを返す。左に払うと右隣（1）、右に払うと左隣（-1）へ移る。
 *
 * @param dx - 始点からの横の動き
 * @param velocity - 離したときの横の速さ（px/秒、右向きが正）
 * @returns 移る向き。払いが短くて遅いときは undefined
 * @example
 * swipeDirection(-60, 0); // => 1
 */
export function swipeDirection(dx: number, velocity: number): 1 | -1 | undefined {
  const flicked = Math.abs(velocity) >= SWIPE_VELOCITY && Math.sign(velocity) === Math.sign(dx);
  if (Math.abs(dx) < SWIPE_DISTANCE && !flicked) return undefined;
  return dx < 0 ? 1 : -1;
}

/**
 * 払った向きの、次の使える項目の番号を返す。端では折り返さない。
 *
 * @param available - 左から並ぶ項目が使えるか
 * @param current - 選んでいる項目の番号
 * @param direction - 右隣なら 1、左隣なら -1
 * @returns 移る先の番号。無ければ undefined
 * @example
 * swipeTarget([true, false, true], 0, 1); // => 2
 */
export function swipeTarget(
  available: readonly boolean[],
  current: number,
  direction: 1 | -1,
): number | undefined {
  for (
    let index = current + direction;
    index >= 0 && index < available.length;
    index += direction
  ) {
    if (available[index]) return index;
  }
  return undefined;
}

/** 面を閉じた状態のバーでも、左右の払いを受けるか */
export const SWIPES_CLOSED_BAR = true;

/**
 * 閉じた状態から面を開くときの段を返す。横向きは全面で開き、縦向きに戻しても全面のままにする。
 *
 * @param low - 横向きか
 * @returns 開く段
 * @example
 * openedStop(true); // => "full"
 */
export const openedStop = (low: boolean): SheetStop => (low ? "full" : "half");

/**
 * 表示する段を返す。横向きは半分で止まらないので、選んだ段が半分でも全面にする。選んだ段は変えないので、縦向きに戻すと半分になる。
 *
 * @param stop - 選んでいる段
 * @param low - 横向きか
 * @returns 表示する段
 * @example
 * shownStop("half", true); // => "full"
 */
export const shownStop = (stop: SheetStop, low: boolean): SheetStop =>
  low && stop === "half" ? "full" : stop;
