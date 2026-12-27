import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drainSteps } from "./steps.logic";
import { INK_NOISE_SEED, INK_NOISE_SIZE, generateInkNoisePixels } from "./ink-noise.logic";

describe("generateInkNoisePixels", () => {
  it("同じシードからは完全に同じ RGBA ピクセル配列を生成する", () => {
    const first = drainSteps(generateInkNoisePixels(32, 5));
    const second = drainSteps(generateInkNoisePixels(32, 5));
    expect(first).toStrictEqual(second);
  });

  it("別のシードからは異なるピクセル配列を生成する", () => {
    const a = drainSteps(generateInkNoisePixels(32, 5));
    const b = drainSteps(generateInkNoisePixels(32, 19));
    expect(a).not.toStrictEqual(b);
  });

  it("指定サイズの RGBA 配列を返し、r・g・b 全チャンネルで値に幅があり alpha はすべて 255 になる", () => {
    const size = 16;
    const pixels = drainSteps(generateInkNoisePixels(size, INK_NOISE_SEED));
    expect(pixels.length).toBe(size * size * 4);

    let minR = 255;
    let maxR = 0;
    let minG = 255;
    let maxG = 0;
    let minB = 255;
    let maxB = 0;
    let allOpaque = true;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i] ?? 0;
      const g = pixels[i + 1] ?? 0;
      const b = pixels[i + 2] ?? 0;
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
      if (g < minG) minG = g;
      if (g > maxG) maxG = g;
      if (b < minB) minB = b;
      if (b > maxB) maxB = b;
      if (pixels[i + 3] !== 255) allOpaque = false;
    }
    expect(allOpaque).toBe(true);
    expect(maxR).toBeGreaterThan(minR);
    expect(maxG).toBeGreaterThan(minG);
    expect(maxB).toBeGreaterThan(minB);
  });

  it("引数を省くと既定サイズ（512×512）の配列を生成する", () => {
    const pixels = drainSteps(generateInkNoisePixels());
    expect(pixels.length).toBe(INK_NOISE_SIZE * INK_NOISE_SIZE * 4);
  });

  it("既定の引数の全画素が、固定した値から 1 バイトも変わらない", () => {
    const hash = createHash("sha256").update(drainSteps(generateInkNoisePixels())).digest("hex");
    expect(hash).toBe("bf724dd8407303327530936a31e42809495be4b786e361ee792eefca568c56a1");
  });
});
