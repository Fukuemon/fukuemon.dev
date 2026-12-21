import { describe, expect, it } from "vitest";
import { drawsInk, inkWaitMs, pointerOffset, skipsIntro, stationStep } from "./garden-input.logic";

const press = (
  key: string,
  mods: Partial<Record<"alt" | "ctrl" | "meta" | "shift", boolean>> = {},
) => ({
  key,
  altKey: mods.alt ?? false,
  ctrlKey: mods.ctrl ?? false,
  metaKey: mods.meta ?? false,
  shiftKey: mods.shift ?? false,
});

describe("stationStep", () => {
  it("右の矢印キーで次へ、左の矢印キーで前へ移る", () => {
    expect([stationStep(press("ArrowRight")), stationStep(press("ArrowLeft"))]).toStrictEqual([
      1, -1,
    ]);
  });

  it("修飾キーを押しているときは移らない", () => {
    const mods = ["alt", "ctrl", "meta", "shift"] as const;
    expect(mods.map((m) => stationStep(press("ArrowRight", { [m]: true })))).toStrictEqual([
      0, 0, 0, 0,
    ]);
  });

  it("矢印キーのほかは移らない", () => {
    expect([stationStep(press("ArrowUp")), stationStep(press("Enter"))]).toStrictEqual([0, 0]);
  });
});

describe("pointerOffset", () => {
  it("画面の中央を 0、左上を -1、右下を 1 にする", () => {
    expect([
      pointerOffset(500, 300, 1000, 600),
      pointerOffset(0, 0, 1000, 600),
      pointerOffset(1000, 600, 1000, 600),
    ]).toStrictEqual([
      [0, 0],
      [-1, -1],
      [1, 1],
    ]);
  });
});

describe("skipsIntro", () => {
  it("Esc と Tab でイントロを飛ばし、ほかのキーでは飛ばさない", () => {
    expect(["Escape", "Tab", "Enter", " "].map(skipsIntro)).toStrictEqual([
      true,
      true,
      false,
      false,
    ]);
  });
});

describe("drawsInk", () => {
  it("墨の線と署名を描く遷移だけを選ぶ", () => {
    expect(["stroke-dashoffset", "--sign-w", "opacity"].map(drawsInk)).toStrictEqual([
      true,
      true,
      false,
    ]);
  });
});

describe("inkWaitMs", () => {
  it("墨の絵を挿入してから描き終えるまでの残りの時間を返す", () => {
    expect(inkWaitMs(1000, 5600, 2000)).toBe(4600);
  });

  it("描き終える時刻を過ぎていれば 0 を返す", () => {
    expect(inkWaitMs(1000, 5600, 9000)).toBe(0);
  });
});
