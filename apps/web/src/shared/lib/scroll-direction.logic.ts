/** 向きを切り替えるのに、同じ向きに進む距離（px） */
export const SCROLL_DIRECTION_DISTANCE_PX = 8;

/** スクロールの操作でなく、ページの中の移動で位置が飛んだときに `document` へ送るイベントの名前 */
export const SCROLL_JUMP = "fd-scroll-jump";

/** 直前の位置と、同じ向きに続けて進んだ距離（下が正） */
export type ScrollTrack = Readonly<{ y: number; travel: number }>;

/** y から数え始める */
export const startScrollTrack = (y: number): ScrollTrack => ({ y, travel: 0 });

/**
 * 次の位置を足して、向きを返す。
 * 向きが変わると距離を数え直し、同じ向きの距離が {@link SCROLL_DIRECTION_DISTANCE_PX} に満たない間と、動いていないときは null を返す。
 */
export function trackScroll(
  track: ScrollTrack,
  y: number,
): Readonly<{ track: ScrollTrack; direction: "down" | "up" | null }> {
  const delta = y - track.y;
  if (delta === 0) return { track, direction: null };
  const travel = Math.sign(delta) === Math.sign(track.travel) ? track.travel + delta : delta;
  const isFar = Math.abs(travel) >= SCROLL_DIRECTION_DISTANCE_PX;
  return { track: { y, travel }, direction: isFar ? (travel > 0 ? "down" : "up") : null };
}
