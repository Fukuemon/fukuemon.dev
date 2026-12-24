// 文字の後ろの余白を描く範囲を、本文の要素の範囲から決める

/** 画面の左上を原点にした範囲（px） */
export type Box = Readonly<{ left: number; top: number; width: number; height: number }>;

/** 1 度に描ける範囲の数。越える分は、並びの後ろから描かない */
export const MAX_MARGINS = 8;

const OFFSCREEN = 200;
const PAD_X = 10;
const PAD_Y = 6;

/**
 * 要素の範囲を、庭が見える間の位置で分ける。
 * @param gaps - 上から順の、間の上端と下端
 * @example
 * ```ts
 * splitBox({ left: 0, top: 0, width: 10, height: 100 }, [[40, 60]]);
 * // 上端 0 で高さ 40 の範囲と、上端 60 で高さ 40 の範囲
 * ```
 */
export function splitBox(box: Box, gaps: readonly (readonly [number, number])[]): Box[] {
  const tops = [box.top, ...gaps.map(([, end]) => end)];
  const bottoms = [...gaps.map(([start]) => start), box.top + box.height];
  return tops.map((top, i) => ({ ...box, top, height: (bottoms[i] ?? top) - top }));
}

/**
 * 画面の近くにある範囲を少し広げて、上から数えた順に `MAX_MARGINS` 個まで返す。
 * @param viewportHeight - 画面の高さ（px）
 */
export function marginBoxes(boxes: readonly Box[], viewportHeight: number): Box[] {
  return boxes
    .filter(({ top, height }) => top + height >= -OFFSCREEN && top <= viewportHeight + OFFSCREEN)
    .slice(0, MAX_MARGINS)
    .map(({ left, top, width, height }) => ({
      left: left - PAD_X,
      top: top - PAD_Y,
      width: width + PAD_X * 2,
      height: height + PAD_Y * 2,
    }));
}
