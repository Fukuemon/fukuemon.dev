/** 遅い端末で画素の倍率を下げる段階（0: 等倍、1: 0.8 倍、2: 0.6 倍） */
export type SlowLevel = 0 | 1 | 2;

/** 遅い端末の判定に持つ状態。`avgMs` はコマの間隔の指数移動平均（ms） */
export type SlowState = Readonly<{
  level: SlowLevel;
  avgMs: number;
}>;

/** 画素の倍率の段階ごとの係数。0.8、0.6 倍の順に下げ、戻さない */
const PIXEL_SCALES: readonly [number, number, number] = [1, 0.8, 0.6];
/** 初期のコマの間隔の目安（ms） */
const INITIAL_AVG_MS = 16;
/** 遅い端末とみなすコマの間隔の平均の境（ms） */
const SLOW_THRESHOLD_MS = 34;
/** タブの切り替えなどで大きく空いたコマの間隔の上限（ms）。これ以上は平均に入れない */
const MAX_MEASURED_GAP_MS = 400;
/** 指数移動平均で新しいコマに掛ける重み */
const EMA_WEIGHT = 0.04;
/** 舞う物だけが動く間の、次のコマまでの最小の間隔（ms）。60Hz で約 30 コマ毎秒にする */
const IDLE_FRAME_GAP_MS = 30;

/**
 * 遅い端末の判定の初期状態を返す。
 * @returns 等倍で平均 16ms の初期状態
 * @example
 * ```ts
 * initialSlowState(); // { level: 0, avgMs: 16 }
 * ```
 */
export function initialSlowState(): SlowState {
  return { level: 0, avgMs: INITIAL_AVG_MS };
}

/**
 * 遅い端末の段階に対応する、画素の倍率の係数を返す。
 * @param level 遅い端末の段階（0、1、2）
 * @returns 画素の倍率に掛ける係数（1、0.8、0.6）
 * @example
 * ```ts
 * slowPixelScale(1); // 0.8
 * ```
 */
export function slowPixelScale(level: SlowLevel): number {
  return PIXEL_SCALES[level];
}

/**
 * 1 コマの間隔から遅い端末の判定を進める。
 * 動きが無い間、アニメーションがオフの間、または 400ms 以上空いたコマは平均に入れない。
 * 平均が 34ms を超えたら段階を 1 つ上げて平均を 16ms に戻し、段階 2 より上には上げず、下げもしない。
 * @param state 今の判定の状態
 * @param gapMs 前のコマからの間隔（ms）
 * @param active カメラが動いている間なら true
 * @param paused アニメーションがオフなら true
 * @returns 次の状態と、段階が変わったかどうか
 * @example
 * ```ts
 * stepSlowState(initialSlowState(), 16, true, false);
 * ```
 */
export function stepSlowState(
  state: SlowState,
  gapMs: number,
  active: boolean,
  paused: boolean,
): Readonly<{ state: SlowState; downgraded: boolean }> {
  if (!active || paused || gapMs <= 0 || gapMs >= MAX_MEASURED_GAP_MS) {
    return { state, downgraded: false };
  }
  const avgMs = state.avgMs * (1 - EMA_WEIGHT) + gapMs * EMA_WEIGHT;
  if (avgMs > SLOW_THRESHOLD_MS && state.level < 2) {
    const nextLevel: SlowLevel = state.level === 0 ? 1 : 2;
    return { state: { level: nextLevel, avgMs: INITIAL_AVG_MS }, downgraded: true };
  }
  return { state: { level: state.level, avgMs }, downgraded: false };
}

/**
 * 舞う物だけが動く間（カメラが止まっている間）に、このコマの描画を飛ばすかを判定する。
 * 前のコマから 30ms 未満なら飛ばし、約 30 コマ毎秒に抑える。
 * @param idle 前のコマでカメラが止まっていたか
 * @param active 今のコマでカメラが動くか
 * @param nowMs 今の時刻（ms）
 * @param lastMs 前の描画の時刻（ms）。初回は 0
 * @returns 描画を飛ばすなら true
 * @example
 * ```ts
 * shouldSkipIdleFrame(true, false, 1016, 1000); // true
 * ```
 */
export function shouldSkipIdleFrame(
  idle: boolean,
  active: boolean,
  nowMs: number,
  lastMs: number,
): boolean {
  return lastMs > 0 && idle && !active && nowMs - lastMs < IDLE_FRAME_GAP_MS;
}
