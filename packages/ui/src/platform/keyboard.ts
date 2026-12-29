/** 画面のキーボードが覆うとみなす高さの下限。アドレス欄の伸び縮みは超えない */
const KEYBOARD_MIN = 120;
/** この拡大率までは、端数の誤差として拡大していないとみなす */
const SCALE_TOLERANCE = 1.01;

/** この高さ未満の画面は、横向きとして扱う。キーボードを除く前の表示領域の高さで比べる */
export const LOW_HEIGHT = 500;

/**
 * 画面のキーボードが覆う高さを返す。ピンチの拡大でも表示領域は低くなるので、拡大中は 0 にする。
 *
 * @param viewportHeight - 拡大とキーボードを含まない表示領域の高さ
 * @param visibleHeight - 見えている領域の高さ
 * @param offsetTop - 見えている領域の上端の位置
 * @param scale - ピンチの拡大率
 * @returns キーボードが覆う高さ。出ていないとみなすときは 0
 * @example
 * keyboardHeight(800, 500, 0, 1); // => 300
 */
export function keyboardHeight(
  viewportHeight: number,
  visibleHeight: number,
  offsetTop: number,
  scale: number,
): number {
  if (scale > SCALE_TOLERANCE) return 0;
  const covered = Math.round(viewportHeight - visibleHeight - offsetTop);
  return covered > KEYBOARD_MIN ? covered : 0;
}
