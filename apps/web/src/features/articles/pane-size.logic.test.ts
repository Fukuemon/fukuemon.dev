import { keyboardInsets } from "@fukuemon/ui/keyboard";
import { describe, expect, it } from "vitest";
import { clampPaneWidth, paneWidthRange, releasedStop, sheetStops } from "./pane-size.logic";

describe("面の段の高さ", () => {
  it.each([
    ["縦長の画面", 800, 0, { closed: 0, half: 520, full: 786 }],
    ["高さ 664 は約 65%", 664, 0, { closed: 0, half: 432, full: 650 }],
    ["高さ 568 は約 65%", 568, 0, { closed: 0, half: 369, full: 554 }],
    ["低い画面は半分を全面の手前に抑える", 360, 0, { closed: 0, half: 330, full: 354 }],
    ["キーボードの分を引く", 800, 300, { closed: 0, half: 330, full: 494 }],
    ["覆う高さが画面より高くても負にしない", 390, 400, { closed: 0, half: 0, full: 0 }],
  ] as const)("%s", (_, viewport, keyboard, expected) => {
    expect(sheetStops(viewport, keyboard)).toStrictEqual(expected);
  });
});

describe("拡大中に回す途中の面の段の高さ", () => {
  it("innerHeight だけが先に変わっても負にしない", () => {
    const last = { covered: 400, bottom: 400, top: 0, layoutWidth: 390, rotated: false };
    const insets = keyboardInsets(
      { layoutHeight: 390, layoutWidth: 390, height: 222, offsetTop: 0, scale: 2 },
      last,
    );
    expect(insets).toStrictEqual(last);
    expect(sheetStops(390, insets?.covered ?? 0)).toStrictEqual({ closed: 0, half: 0, full: 0 });
  });
});

describe("面を離したときの段", () => {
  const stops = sheetStops(800, 0);

  it.each([
    ["ゆっくり離すと近い段", 470, 0, "half"],
    ["ゆっくり離すと近い段（下）", 100, 0, "closed"],
    ["上に弾くと次の段", 530, 600, "full"],
    ["下に弾くと前の段", 460, -900, "closed"],
    ["全面より上で上に弾くと全面", 790, 900, "full"],
    ["閉じより下で下に弾くと閉じる", 0, -900, "closed"],
    ["少し速いと進む先の近い段", 600, 500, "full"],
  ] as const)("%s", (_, height, velocity, expected) => {
    expect(releasedStop(stops, height, velocity)).toBe(expected);
  });
});

describe("PC の面の幅", () => {
  it.each([
    [1280, { min: 420, max: 816, initial: 666 }],
    [884, { min: 420, max: 420, initial: 420 }],
    [883, { min: 360, max: 499, initial: 459 }],
    [860, { min: 360, max: 476, initial: 447 }],
    [800, { min: 360, max: 416, initial: 416 }],
    [768, { min: 360, max: 384, initial: 384 }],
  ] as const)("画面幅 %s", (width, expected) => {
    expect(paneWidthRange(width)).toStrictEqual(expected);
  });

  it.each([
    [100, 360],
    [999, 800],
    [500.4, 500],
  ] as const)("%s は %s に収める", (value, expected) => {
    expect(clampPaneWidth(value, 360, 800)).toBe(expected);
  });
});
