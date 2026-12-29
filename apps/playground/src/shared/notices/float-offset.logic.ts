/** 位置の計算で扱う矩形。 */
export type FloatRect = Readonly<{ left: number; right: number; top: number; bottom: number }>;

/**
 * 基準の線（anchorTop）から何 px 上にボタンの下端を置くかを返す。下端の操作の行に重なる間は、その行の上端から gap だけ上へ上げる。
 *
 * @param input - 基準の線、ボタンの左右と高さ、基準との間隔、避ける行の矩形
 * @returns 基準の線からボタンの下端までの距離（px）
 * @example
 * floatOffset({ anchorTop: 600, left: 300, right: 370, height: 24, gap: 12, rows: [] }); // => 12
 */
export function floatOffset({
  anchorTop,
  left,
  right,
  height,
  gap,
  rows,
}: {
  anchorTop: number;
  left: number;
  right: number;
  height: number;
  gap: number;
  rows: readonly FloatRect[];
}): number {
  const inColumn = rows.filter((row) => row.left < right && row.right > left);
  let offset = gap;
  let moved = true;
  while (moved) {
    moved = false;
    for (const row of inColumn) {
      const bottom = anchorTop - offset;
      // constraint: ボタンの押せる領域は見た目より下へ広いので、下端の gap の分まで行と重ねない
      if (row.top < bottom + gap && row.bottom > bottom - height) {
        offset = anchorTop - row.top + gap;
        moved = true;
      }
    }
  }
  return offset;
}
