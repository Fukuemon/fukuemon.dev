import { present } from "../../../shared/lib/present.logic";
import { rng, type Rng } from "../../../shared/lib/rng";
import type { Steps } from "./steps.logic";

/** 墨の雑音テクスチャの既定の一辺のピクセル数 */
export const INK_NOISE_SIZE = 512;

/** 墨の雑音テクスチャの既定の乱数シード */
export const INK_NOISE_SEED = 5;

/** 画素を作る途中で止まれる行の間隔 */
const ROWS_PER_STEP = 16;

type NoiseLayer = Readonly<{
  grid: Float32Array;
  freqX: number;
  freqY: number;
  weight: number;
}>;

function buildNoiseLayer(rand: Rng, freqX: number, freqY: number, weight: number): NoiseLayer {
  const grid = new Float32Array(freqX * freqY);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();
  return { grid, freqX, freqY, weight };
}

/** 層の格子を、テクスチャの x の列ごとに参照する位置と重み */
type NoiseColumns = Readonly<{
  layer: NoiseLayer;
  left: Int32Array;
  right: Int32Array;
  leftWeight: Float64Array;
  rightWeight: Float64Array;
}>;

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function prepareColumns(layer: NoiseLayer, size: number): NoiseColumns {
  const left = new Int32Array(size);
  const right = new Int32Array(size);
  // constraint: Float32Array では重みが丸められ、画素が変わる
  const leftWeight = new Float64Array(size);
  const rightWeight = new Float64Array(size);
  for (let x = 0; x < size; x++) {
    const u = (x / size) * layer.freqX;
    const col0 = Math.floor(u);
    const a = smoothstep(u - col0);
    left[x] = col0 % layer.freqX;
    right[x] = (col0 + 1) % layer.freqX;
    leftWeight[x] = 1 - a;
    rightWeight[x] = a;
  }
  return { layer, left, right, leftWeight, rightWeight };
}

/** 1 行分の `sums` に、層の値を重みを掛けて足す。行の参照位置と重みは、行の中で変わらないので先に求める */
function addLayerRow(sums: Float64Array, columns: NoiseColumns, y: number, size: number): void {
  const { left, right, leftWeight, rightWeight } = columns;
  const { grid, freqX, freqY, weight } = columns.layer;
  const v = (y / size) * freqY;
  const row0 = Math.floor(v);
  const topOffset = (row0 % freqY) * freqX;
  const bottomOffset = ((row0 + 1) % freqY) * freqX;
  const b = smoothstep(v - row0);
  for (let x = 0; x < size; x++) {
    const c0 = present(left[x]);
    const c1 = present(right[x]);
    const a0 = present(leftWeight[x]);
    const a1 = present(rightWeight[x]);
    const top = present(grid[topOffset + c0]) * a0 + present(grid[topOffset + c1]) * a1;
    const bottom = present(grid[bottomOffset + c0]) * a0 + present(grid[bottomOffset + c1]) * a1;
    sums[x] = present(sums[x]) + (top * (1 - b) + bottom * b) * weight;
  }
}

/** r、g、b の順の層の組。乱数を呼ぶ順で画素が決まる */
function buildChannelLayers(rand: Rng): readonly (readonly NoiseLayer[])[] {
  const cloud: readonly NoiseLayer[] = [
    buildNoiseLayer(rand, 4, 4, 0.42),
    buildNoiseLayer(rand, 9, 9, 0.3),
    buildNoiseLayer(rand, 21, 21, 0.18),
    buildNoiseLayer(rand, 47, 47, 0.1),
  ];
  const grain: readonly NoiseLayer[] = [
    buildNoiseLayer(rand, 128, 128, 0.35),
    buildNoiseLayer(rand, 256, 256, 0.3),
    buildNoiseLayer(rand, 40, 200, 0.35),
  ];
  const streak: readonly NoiseLayer[] = [
    buildNoiseLayer(rand, 3, 60, 0.4),
    buildNoiseLayer(rand, 7, 128, 0.36),
    buildNoiseLayer(rand, 17, 256, 0.24),
  ];
  return [cloud, grain, streak];
}

/**
 * 墨の材質が共有する雑音テクスチャの RGBA ピクセル配列を生成する。
 * `r` ににじみ、`g` に紙の目、`b` に筆のかすれ（u 方向に長い筋）、`a` に 255 を格納する。
 * @param size テクスチャの一辺のピクセル数（既定は 512）
 * @param seed 乱数のシード（既定は 5）
 * @returns `size * size * 4` バイトの RGBA 配列。16 行ごとに止まれる
 * @example
 * ```ts
 * const pixels = yield* generateInkNoisePixels(64, 5);
 * ```
 */
export function* generateInkNoisePixels(
  size: number = INK_NOISE_SIZE,
  seed: number = INK_NOISE_SEED,
): Steps<Uint8Array> {
  const channels = buildChannelLayers(rng(seed)).map((layers) =>
    layers.map((layer) => prepareColumns(layer, size)),
  );

  const pixels = new Uint8Array(size * size * 4);
  const sums = new Float64Array(size);
  for (let y = 0; y < size; y++) {
    for (const [channel, columnsOfLayers] of channels.entries()) {
      sums.fill(0);
      for (const columns of columnsOfLayers) addLayerRow(sums, columns, y, size);
      for (let x = 0; x < size; x++) pixels[(y * size + x) * 4 + channel] = 255 * present(sums[x]);
    }
    for (let x = 0; x < size; x++) pixels[(y * size + x) * 4 + 3] = 255;
    if (y % ROWS_PER_STEP === ROWS_PER_STEP - 1) yield;
  }
  return pixels;
}
