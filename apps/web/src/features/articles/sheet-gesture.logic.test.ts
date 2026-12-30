import { describe, expect, it } from "vitest";
import { releasedStop, sheetStops } from "./pane-size.logic";
import { openedStop, shownStop, swipeDirection, swipeTarget } from "./sheet-gesture.logic";

describe("左右に払って移る向き", () => {
  it.each([
    ["左に 48px", -48, 0, 1],
    ["右に 48px", 48, 0, -1],
    ["短くて遅い", -47, 0, undefined],
    ["短くても速い", -20, -600, 1],
    ["左へ引いて速く戻す", -10, 600, undefined],
    ["始点まで速く戻す", 0, 600, undefined],
    ["長く引けば戻す速さを問わない", -60, 600, 1],
  ] as const)("%s", (_, dx, velocity, expected) => {
    expect(swipeDirection(dx, velocity)).toBe(expected);
  });
});

describe("移る先の項目", () => {
  it.each([
    ["右隣", [true, true, true], 1, 1, 2],
    ["左隣", [true, true, true], 1, -1, 0],
    ["使えない項目を飛ばす", [true, false, false, true], 0, 1, 3],
    ["右の端では移らない", [true, true], 1, 1, undefined],
    ["左の端では移らない", [true, true], 0, -1, undefined],
    ["使える項目が残らない", [true, false], 0, 1, undefined],
  ] as const)("%s", (_, available, current, direction, expected) => {
    expect(swipeTarget(available, current, direction)).toBe(expected);
  });
});

describe("横向きの面の段", () => {
  it.each([
    ["half", true, "full"],
    ["half", false, "half"],
    ["closed", true, "closed"],
    ["full", false, "full"],
  ] as const)("%s を横向き=%s で出すと %s", (stop, low, expected) => {
    expect(shownStop(stop, low)).toBe(expected);
  });

  it("閉じた状態から開く段は、横向きは全面、縦向きは半分", () => {
    expect([openedStop(true), openedStop(false)]).toStrictEqual(["full", "half"]);
  });

  it("全面と閉じた状態だけで止める", () => {
    const stops = sheetStops(330, 0);
    const released = [50, 160, 170, 320].map((height) =>
      releasedStop(stops, height, 0, ["closed", "full"]),
    );
    expect(released).toStrictEqual(["closed", "closed", "full", "full"]);
  });
});
