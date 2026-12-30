/** 画面のキーボードが覆うとみなす高さの下限。アドレス欄の伸び縮みは超えない */
const KEYBOARD_MIN = 120;
/** この拡大率までは、端数の誤差として拡大していないとみなす */
const SCALE_TOLERANCE = 1.01;
/** 掛け戻した高さの差のうち、この値までの負の値は丸めの誤差とみなす */
const ROUNDING_ERROR = 1;
/** 拡大中は、最後の知らせからこの時間が経ってから、キーボードが閉じたかを判定する */
export const KEYBOARD_SETTLE_MS = 500;

/** ピンチで拡大しているか。端数の誤差は拡大とみなさない。 */
export const isPinchZoomed = (scale: number): boolean => scale > SCALE_TOLERANCE;

/** この高さ未満の画面は、横向きとして扱う。キーボードを除く前の表示領域の高さで比べる */
export const LOW_HEIGHT = 500;

/** 見えている領域の実測値。 */
export type ViewportMetrics = Readonly<{
  /** 拡大とキーボードを含まない表示領域の高さ */
  layoutHeight: number;
  /** 拡大を含まない表示領域の幅。端末を回すと変わる */
  layoutWidth: number;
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
  /** 拡大していないときに最後に測った、表示領域の幅 */
  layoutWidth: number;
  /** 拡大中に端末を回したか。回した後は、拡大が終わるまで実測のたびに計算し直す */
  rotated: boolean;
}>;

/**
 * 画面のキーボードで入力しているかと、面を置く位置を返す。
 * ピンチの拡大中は表示領域が低くなるので、直前が入力中なら直前の値を使い続け、入力中でなければ入力中にしない。
 * 拡大中に端末を回した（幅が変わった）後は、回した後の高さに合わせて、下端だけを覆う値を返す。
 * 拡大中は、mayClose が false の間、閉じたとみなす差でも直前の値を返す。
 *
 * @param viewport - 見えている領域の実測値
 * @param last - 直前の値。直前が入力中でなければ undefined
 * @param mayClose - 拡大中に、閉じたと判定してよいか。最後の知らせから {@link KEYBOARD_SETTLE_MS} 経ったときに true を渡す
 * @returns 入力中の値。入力中でないとみなすときは undefined
 * @example
 * keyboardInsets({ layoutHeight: 800, layoutWidth: 390, height: 500, offsetTop: 100, scale: 1 }, undefined);
 * // => { covered: 300, bottom: 200, top: 100, layoutWidth: 390, rotated: false }
 */
export function keyboardInsets(
  { layoutHeight, layoutWidth, height, offsetTop, scale }: ViewportMetrics,
  last: KeyboardInsets | undefined,
  mayClose = false,
): KeyboardInsets | undefined {
  if (isPinchZoomed(scale))
    return last && zoomedInsets(layoutHeight - height * scale, layoutWidth, last, mayClose);
  const covered = Math.round(layoutHeight - height);
  if (covered <= KEYBOARD_MIN) return undefined;
  return {
    covered,
    bottom: Math.max(0, Math.round(layoutHeight - height - offsetTop)),
    top: Math.round(offsetTop),
    layoutWidth,
    rotated: false,
  };
}

/**
 * 直前の値を保っている間に、置く値を返す。覆う高さが今の表示領域に対して大きすぎるときは、
 * 面の高さが残るように抑え、下端だけを覆う値にする。判定に使う直前の値は変えない。
 *
 * @param insets - 保っている直前の値
 * @param layoutHeight - 今の表示領域の高さ
 * @returns 置く値。抑える必要が無いときは insets
 * @example
 * placedInsets({ covered: 400, bottom: 300, top: 100, layoutWidth: 390, rotated: false }, 390);
 * // => { covered: 270, bottom: 270, top: 0, layoutWidth: 390, rotated: false }
 */
export function placedInsets(insets: KeyboardInsets, layoutHeight: number): KeyboardInsets {
  const covered = Math.max(0, layoutHeight - KEYBOARD_MIN);
  if (insets.covered <= covered) return insets;
  return { ...insets, covered, bottom: covered, top: 0 };
}

/** 拡大中の値。拡大中の height は拡大した分だけ低いので、呼ぶ側で掛け戻した差を受け取る */
function zoomedInsets(
  difference: number,
  layoutWidth: number,
  last: KeyboardInsets,
  mayClose: boolean,
): KeyboardInsets | undefined {
  const covered = Math.round(difference);
  // constraint: 回す途中は高さと拡大率が別々に届き、差が負になる。キーボードを閉じたときは 0 に近い値になる
  if (covered < -ROUNDING_ERROR) return last;
  // constraint: 回す途中は innerHeight と visualViewport の高さが別々に届き、差が一時的に閉じたときの値になる
  if (covered <= KEYBOARD_MIN) return mayClose ? undefined : last;
  if (!last.rotated && layoutWidth === last.layoutWidth) return last;
  // constraint: 拡大中の offsetTop は指で動かした分を含むので、上端の位置に使わない
  return { covered, bottom: covered, top: 0, layoutWidth: last.layoutWidth, rotated: true };
}
