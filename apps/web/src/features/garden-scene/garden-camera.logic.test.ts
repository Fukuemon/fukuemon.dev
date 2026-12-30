import { describe, expect, it } from "vitest";
import { easeInOut, enterProgress, introFov, pixelRatio } from "./garden-camera.logic";
import { INTRO } from "../../domain/intro-timing";
import { DESIGN } from "../../domain/layout";

describe("easeInOut", () => {
  it("0 で 0、0.5 で 0.5、1 で 1 を返す", () => {
    expect([easeInOut(0), easeInOut(0.5), easeInOut(1)]).toStrictEqual([0, 0.5, 1]);
  });

  it("始めはゆっくり進む", () => {
    expect(easeInOut(0.1)).toBeLessThan(0.1);
  });
});

describe("pixelRatio", () => {
  it("縦長の画面は 1.25、横長の画面は 1.5 までにする", () => {
    expect([pixelRatio(3, true), pixelRatio(3, false), pixelRatio(1, false)]).toStrictEqual([
      1.25, 1.5, 1,
    ]);
  });

  it("端末の倍率が 0 のときは 1 にする", () => {
    expect(pixelRatio(0, false)).toBe(1);
  });
});

describe("introFov", () => {
  it("16:9 の画面では、設計の画角と同じにする", () => {
    expect(introFov(1600, 900)).toBeCloseTo(DESIGN.fov);
  });

  it("16:9 より横長の画面では、幅に合わせて切り取り、画角を狭くする", () => {
    expect(introFov(2400, 900)).toBeLessThan(DESIGN.fov);
  });

  it("縦長の画面では、SVG を幅の 1.25 倍にした切り取り方にする", () => {
    const tan = Math.tan((DESIGN.fov * Math.PI) / 360);
    const expected = (Math.atan((tan * 800) / ((400 * 1.25 * 9) / 16)) * 360) / Math.PI;
    expect(introFov(400, 800)).toBeCloseTo(expected);
  });
});

describe("enterProgress", () => {
  it("色を差し始めた時刻では、移動も淡彩も 0 である", () => {
    expect(enterProgress(0)).toStrictEqual({ move: 0, tint: 0 });
  });

  it("移動と淡彩の長さを過ぎたら、どちらも 1 である", () => {
    expect(enterProgress(INTRO.move0 + INTRO.move)).toStrictEqual({ move: 1, tint: 1 });
  });

  it("淡彩は INTRO.tint0 から、移動は INTRO.move0 から進み始める", () => {
    const p = enterProgress(INTRO.move0);
    expect({ move: p.move, tinting: p.tint > 0 }).toStrictEqual({ move: 0, tinting: true });
  });
});
