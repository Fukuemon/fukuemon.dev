import { describe, expect, it } from "vitest";
import { INK_NOISE_SEED, INK_NOISE_SIZE, generateInkNoisePixels } from "./ink-noise.logic";

describe("generateInkNoisePixels", () => {
  it("同じシードからは完全に同じ RGBA ピクセル配列を生成する", () => {
    const first = generateInkNoisePixels(32, 5);
    const second = generateInkNoisePixels(32, 5);
    expect(first).toStrictEqual(second);
  });

  it("別のシードからは異なるピクセル配列を生成する", () => {
    const a = generateInkNoisePixels(32, 5);
    const b = generateInkNoisePixels(32, 19);
    expect(a).not.toStrictEqual(b);
  });

  it("指定サイズの RGBA 配列を返し、alpha チャンネルはすべて 255 になる", () => {
    const size = 16;
    const pixels = generateInkNoisePixels(size, INK_NOISE_SEED);
    expect(pixels.length).toBe(size * size * 4);

    let minR = 255;
    let maxR = 0;
    let allOpaque = true;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i] ?? 0;
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
      if (pixels[i + 3] !== 255) allOpaque = false;
    }
    expect(allOpaque).toBe(true);
    expect(maxR).toBeGreaterThan(minR);
  });

  it("引数を省くと既定サイズ（512×512）の配列を生成する", () => {
    const pixels = generateInkNoisePixels();
    expect(pixels.length).toBe(INK_NOISE_SIZE * INK_NOISE_SIZE * 4);
  });
});
