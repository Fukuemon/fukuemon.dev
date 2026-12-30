/** 下から出る面を引いて離したときの判定。DOM を読まず、値を受けて値を返す。 */

// constraint: 速さと先読みの値は、記事の面 (features/articles/pane-size.logic.ts) と同じにする
const AHEAD_SECONDS = 0.15;
const FLICK_VELOCITY = 550;
/** ゆっくり離したときは、面の高さのこの割合を超えて下げていれば閉じる */
const CLOSE_RATIO = 0.5;

/**
 * 面を引いて離したときに閉じるかを返す。
 *
 * @param dy - 引き下げた距離
 * @param height - 面の高さ
 * @param velocity - 下向きを正にした、離したときの速さ（px/秒）
 * @returns 閉じるか
 * @example
 * closesOnRelease(200, 300, 0); // => true
 */
export function closesOnRelease(dy: number, height: number, velocity: number): boolean {
  if (velocity > FLICK_VELOCITY) return true;
  if (velocity < -FLICK_VELOCITY) return false;
  return dy + velocity * AHEAD_SECONDS > height * CLOSE_RATIO;
}
