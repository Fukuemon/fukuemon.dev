import { describe, expect, it } from "vitest";
import { hairCount, toStroke } from "./stroke.logic";

describe("hairCount", () => {
  it("太さ 1.5 px ごとに毛を 1 本にし、丸める", () => {
    expect([hairCount(3), hairCount(30), hairCount(2.4)]).toStrictEqual([2, 20, 2]);
  });

  it("細い筆でも、毛を 1 本は持つ", () => {
    expect(hairCount(0.5)).toBe(1);
  });
});

describe("toStroke", () => {
  it("省いた値に既定の値を入れる", () => {
    const { layer, dry, tin, tout, lw } = toStroke(
      "mid",
      [
        [0, 0],
        [10, 0],
      ],
      { w: 3, a: 0.5, t0: 0, dur: 100 },
    );
    expect({ layer, dry, tin, tout, lw }).toStrictEqual({
      layer: "mid",
      dry: 0.4,
      tin: 0.12,
      tout: 0.3,
      lw: 1.7,
    });
  });

  it("渡した値は、既定の値で上書きしない", () => {
    const { dry, tin, tout, lw } = toStroke(
      "near",
      [
        [0, 0],
        [10, 0],
      ],
      { w: 3, a: 0.5, t0: 0, dur: 100, dry: 0, tin: 0, tout: 0, lw: 0 },
    );
    expect({ dry, tin, tout, lw }).toStrictEqual({ dry: 0, tin: 0, tout: 0, lw: 0 });
  });

  it("中心線を 3 px ごとに取り直す", () => {
    const { p } = toStroke(
      "far",
      [
        [0, 0],
        [30, 0],
      ],
      { w: 3, a: 0.5, t0: 0, dur: 100 },
    );
    expect(p).toHaveLength(11);
  });
});
