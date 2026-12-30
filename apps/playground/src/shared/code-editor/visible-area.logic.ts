/** 表示領域の座標で表した矩形。 */
export type Area = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/** 矩形が、表示領域と正の面積で重なるかを返す。辺が接するだけのときと、幅か高さが 0 のときは false。 */
export function overlapsArea(rect: Area, viewport: Area): boolean {
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    rect.left < viewport.left + viewport.width &&
    rect.left + rect.width > viewport.left &&
    rect.top < viewport.top + viewport.height &&
    rect.top + rect.height > viewport.top
  );
}
