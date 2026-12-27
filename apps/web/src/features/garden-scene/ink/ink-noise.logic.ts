import { present } from "../../../shared/lib/present.logic";
import { rng, type Rng } from "../../../shared/lib/rng";

/** 墨の雑音テクスチャの既定の一辺のピクセル数 */
export const INK_NOISE_SIZE = 512;

/** 墨の雑音テクスチャの既定の乱数シード */
export const INK_NOISE_SEED = 5;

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

function sampleNoiseLayers(
  layers: readonly NoiseLayer[],
  x: number,
  y: number,
  size: number,
): number {
  let sum = 0;
  for (const { grid, freqX, freqY, weight } of layers) {
    const u = (x / size) * freqX;
    const v = (y / size) * freqY;
    const col0 = Math.floor(u);
    const row0 = Math.floor(v);
    const col1 = (col0 + 1) % freqX;
    const row1 = (row0 + 1) % freqY;
    const c0 = col0 % freqX;
    const r0 = row0 % freqY;
    const rawA = u - col0;
    const rawB = v - row0;
    const a = rawA * rawA * (3 - 2 * rawA);
    const b = rawB * rawB * (3 - 2 * rawB);
    const top = present(grid[r0 * freqX + c0]) * (1 - a) + present(grid[r0 * freqX + col1]) * a;
    const bottom =
      present(grid[row1 * freqX + c0]) * (1 - a) + present(grid[row1 * freqX + col1]) * a;
    sum += (top * (1 - b) + bottom * b) * weight;
  }
  return sum;
}

/**
 * 墨の材質が共有する雑音テクスチャの RGBA ピクセル配列を生成する。
 * `r` ににじみ、`g` に紙の目、`b` に筆のかすれ（u 方向に長い筋）、`a` に 255 を格納する。
 * @param size テクスチャの一辺のピクセル数（既定は 512）
 * @param seed 乱数のシード（既定は 5）
 * @returns `size * size * 4` バイトの RGBA 配列
 * @example
 * ```ts
 * const pixels = generateInkNoisePixels(64, 5);
 * ```
 */
export function generateInkNoisePixels(
  size: number = INK_NOISE_SIZE,
  seed: number = INK_NOISE_SEED,
): Uint8Array {
  const rand = rng(seed);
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

  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const offset = (y * size + x) * 4;
      pixels[offset] = 255 * sampleNoiseLayers(cloud, x, y, size);
      pixels[offset + 1] = 255 * sampleNoiseLayers(grain, x, y, size);
      pixels[offset + 2] = 255 * sampleNoiseLayers(streak, x, y, size);
      pixels[offset + 3] = 255;
    }
  }
  return pixels;
}
