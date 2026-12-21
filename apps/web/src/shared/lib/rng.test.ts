import { describe, expect, it } from "vitest";
import { rng } from "./rng";

const take = (seed: number) => Array.from({ length: 8 }, rng(seed));

describe("rng", () => {
  it("同じ種からは同じ列を返す", () => {
    expect(take(7)).toStrictEqual(take(7));
  });

  it("違う種からは違う列を返す", () => {
    expect(take(7)).not.toStrictEqual(take(8));
  });

  it("0 以上 1 未満の値を返す", () => {
    expect(take(7).every((v) => v >= 0 && v < 1)).toBe(true);
  });
});
