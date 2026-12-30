/**
 * 記事の面の高さ（スマホ）と幅（PC）の計算。値は確定した画面の見本に合わせる。
 * DOM を読まず、値を受けて値を返す。
 */

/** 面の高さの段。閉じた状態、半分、全面 */
export type SheetStop = "closed" | "half" | "full";

const STOP_ORDER: readonly SheetStop[] = ["closed", "half", "full"];

const HALF_RATIO = 0.65;
const HALF_MIN = 330;
/** 半分の段を全面の段より、少なくともこれだけ低くする */
const HALF_GAP = 24;
/** 全面の段で画面の上に残す余白。低い画面（横向き、拡大）では小さくする */
const FULL_GAP = 14;
const FULL_GAP_LOW = 6;
const LOW_VIEWPORT = 520;

/**
 * 面の 3 つの段の高さを返す。
 *
 * @param viewportHeight - 表示領域の高さ
 * @param keyboardHeight - 画面のキーボードが覆う高さ
 * @returns 段ごとの高さ
 * @example
 * sheetStops(800, 0).half; // => 520
 */
export function sheetStops(
  viewportHeight: number,
  keyboardHeight: number,
): Record<SheetStop, number> {
  const height = Math.max(0, viewportHeight - keyboardHeight);
  const full = Math.max(0, height - (height < LOW_VIEWPORT ? FULL_GAP_LOW : FULL_GAP));
  const half = Math.max(
    0,
    Math.min(full - HALF_GAP, Math.max(Math.round(height * HALF_RATIO), HALF_MIN)),
  );
  return { closed: 0, half, full };
}

/** 指を離した後に、面が進むとみなす時間（秒） */
const AHEAD_SECONDS = 0.15;
/** この速さ（px/秒）を超えて引くと、近さによらず次の段に送る */
const FLICK_VELOCITY = 550;

/**
 * 面を引いて離したときに止める段を返す。
 *
 * @param stops - 段ごとの高さ
 * @param height - 離したときの面の高さ
 * @param velocity - 面が高くなる向きを正にした速さ（px/秒）
 * @param order - 止まってよい段を低い順に並べる
 * @returns 止める段
 * @example
 * releasedStop(sheetStops(800, 0), 470, 0); // => "half"
 */
export function releasedStop(
  stops: Record<SheetStop, number>,
  height: number,
  velocity: number,
  order: readonly SheetStop[] = STOP_ORDER,
): SheetStop {
  if (velocity > FLICK_VELOCITY) return order.find((name) => stops[name] > height) ?? "full";
  if (velocity < -FLICK_VELOCITY) {
    return order.findLast((name) => stops[name] < height) ?? "closed";
  }
  const ahead = height + velocity * AHEAD_SECONDS;
  return order.reduce((best, name) =>
    Math.abs(stops[name] - ahead) < Math.abs(stops[best] - ahead) ? name : best,
  );
}

const PANE_INITIAL_RATIO = 0.52;
const PANE_MIN = 420;
const ARTICLE_MIN = 440;
/** 面の左右の余白の合計。ArticlePlayground.module.css の `--app-space-md` の 2 つ分 */
const PANE_MARGINS = 24;
/** 面と本文の 2 つの最小幅と余白が収まらない画面幅。これより狭いときは両方の最小幅を `NARROW_MIN` にする */
const NARROW_VIEWPORT = PANE_MIN + ARTICLE_MIN + PANE_MARGINS;
const NARROW_MIN = 360;

/**
 * 画面幅に対する、PC の面の幅の下限、上限、初期値を返す。
 *
 * @param viewportWidth - 表示領域の幅
 * @returns 下限、上限、初期値
 * @example
 * paneWidthRange(1280).initial; // => 666
 * paneWidthRange(1280).max; // => 816
 */
export function paneWidthRange(viewportWidth: number): {
  min: number;
  max: number;
  initial: number;
} {
  const narrow = viewportWidth < NARROW_VIEWPORT;
  const min = narrow ? NARROW_MIN : PANE_MIN;
  const articleMin = narrow ? NARROW_MIN : ARTICLE_MIN;
  const max = Math.max(min, viewportWidth - PANE_MARGINS - articleMin);
  return { min, max, initial: clampPaneWidth(viewportWidth * PANE_INITIAL_RATIO, min, max) };
}

/**
 * 面の幅を範囲に収めて整数にする。
 *
 * @param width - 指定の幅
 * @param min - 下限
 * @param max - 上限
 * @returns 収めた幅
 * @example
 * clampPaneWidth(100, 360, 800); // => 360
 */
export const clampPaneWidth = (width: number, min: number, max: number): number =>
  Math.round(Math.min(max, Math.max(min, width)));
