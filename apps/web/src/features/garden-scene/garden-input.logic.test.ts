import { describe, expect, it } from "vitest";
import { drawsInk, inkWaitMs, skipsIntro } from "./garden-input.logic";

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
