/** 画面のキーボードが覆うとみなす高さの下限。アドレス欄の伸び縮みは超えない */
const KEYBOARD_MIN = 120;
/** この拡大率までは、端数の誤差として拡大していないとみなす */
const SCALE_TOLERANCE = 1.01;

/** この高さ未満の画面は、横向きとして扱う。キーボードを除く前の表示領域の高さで比べる */
export const LOW_HEIGHT = 500;

/** 見えている領域の実測値。 */
export type ViewportMetrics = Readonly<{
  /** 拡大とキーボードを含まない表示領域の高さ */
  layoutHeight: number;
  /** 見えている領域の高さ */
  height: number;
  /** 見えている領域の上端の位置 */
  offsetTop: number;
  /** ピンチの拡大率 */
  scale: number;
}>;

/** 画面のキーボードで入力している間の、面を置く位置の値。 */
export type KeyboardInsets = Readonly<{
  /** キーボードが覆う高さ。表示領域の上端がずれていても引かない */
  covered: number;
  /** 見えている領域の下端から、表示領域の下端までの高さ。負なら 0 */
  bottom: number;
  /** 見えている領域の上端の位置 */
  top: number;
}>;

/**
 * 画面のキーボードで入力しているかと、面を置く位置を返す。
 * ピンチの拡大中は表示領域が低くなるので、直前が入力中なら直前の値を使い続け、入力中でなければ入力中にしない。
 *
 * @param viewport - 見えている領域の実測値
 * @param last - 直前の値。直前が入力中でなければ undefined
 * @returns 入力中の値。入力中でないとみなすときは undefined
 * @example
 * keyboardInsets({ layoutHeight: 800, height: 500, offsetTop: 100, scale: 1 }, undefined);
 * // => { covered: 300, bottom: 200, top: 100 }
 */
export function keyboardInsets(
  { layoutHeight, height, offsetTop, scale }: ViewportMetrics,
  last: KeyboardInsets | undefined,
): KeyboardInsets | undefined {
  if (scale > SCALE_TOLERANCE) {
    // constraint: 拡大中の height は拡大した分だけ低いので、掛け戻してキーボードが閉じたかを見る
    return Math.round(layoutHeight - height * scale) > KEYBOARD_MIN ? last : undefined;
  }
  const covered = Math.round(layoutHeight - height);
  if (covered <= KEYBOARD_MIN) return undefined;
  return {
    covered,
    bottom: Math.max(0, Math.round(layoutHeight - height - offsetTop)),
    top: Math.round(offsetTop),
  };
}
