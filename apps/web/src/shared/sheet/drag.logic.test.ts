import { describe, expect, it } from "vitest";
import { dragAxis, startsAtEdge } from "./drag.logic";

describe("指の動きの向き", () => {
  it.each([
    ["8px 動くまでは決めない", 5, 5, undefined],
    ["横に 8px", 8, 0, "x"],
    ["縦に 8px", 0, -8, "y"],
    ["横が長い", 10, 9, "x"],
    ["斜めの 45 度は縦", 8, 8, "y"],
  ] as const)("%s", (_, dx, dy, expected) => {
    expect(dragAxis(dx, dy)).toBe(expected);
  });
});

describe("画面の端で始まる動き", () => {
  it.each([
    [0, true],
    [24, true],
    [25, false],
    [365, false],
    [366, true],
  ] as const)("幅 390 の %s は %s", (x, expected) => {
    expect(startsAtEdge(x, 390)).toBe(expected);
  });
});
