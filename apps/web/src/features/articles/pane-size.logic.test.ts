import { describe, expect, it } from "vitest";
import { clampPaneWidth, paneWidthRange, releasedStop, sheetStops } from "./pane-size.logic";

describe("面の段の高さ", () => {
  it.each([
    ["縦長の画面", 800, 0, { closed: 0, half: 464, full: 786 }],
    ["低い画面は半分を全面の手前に抑える", 360, 0, { closed: 0, half: 330, full: 354 }],
    ["キーボードの分を引く", 800, 300, { closed: 0, half: 330, full: 494 }],
  ] as const)("%s", (_, viewport, keyboard, expected) => {
    expect(sheetStops(viewport, keyboard)).toStrictEqual(expected);
  });
});

describe("面を離したときの段", () => {
  const stops = sheetStops(800, 0);

  it.each([
    ["ゆっくり離すと近い段", 470, 0, "half"],
    ["ゆっくり離すと近い段（下）", 100, 0, "closed"],
    ["上に弾くと次の段", 470, 900, "full"],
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
    [1280, { min: 420, max: 840, initial: 666 }],
    [860, { min: 420, max: 420, initial: 420 }],
    [800, { min: 360, max: 440, initial: 416 }],
    [768, { min: 360, max: 408, initial: 399 }],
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
