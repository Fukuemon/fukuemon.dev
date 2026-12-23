import { describe, expect, it } from "vitest";
import { catmullRom, sample } from "./curve.logic";

describe("catmullRom", () => {
  it("t が 0 のときは b を、1 のときは c を返す", () => {
    expect([catmullRom(0, 2, 5, 9, 0), catmullRom(0, 2, 5, 9, 1)]).toStrictEqual([2, 5]);
  });

  it("制御点が等間隔に並ぶときは、b と c を直線で補う", () => {
    expect(catmullRom(0, 10, 20, 30, 0.25)).toBe(12.5);
  });
});

describe("sample", () => {
  it("始めの点と終わりの点を通り、間を step ほどの間隔で埋める", () => {
    const p = sample(
      [
        [0, 0],
        [30, 0],
      ],
      3,
    );
    expect({ first: p[0], last: p.at(-1), length: p.length }).toStrictEqual({
      first: [0, 0],
      last: [30, 0],
      length: 11,
    });
  });

  it("短い区間でも、区間ごとに 2 点以上を取る", () => {
    const p = sample(
      [
        [0, 0],
        [1, 0],
        [2, 0],
      ],
      3,
    );
    expect(p).toHaveLength(5);
  });

  it("空の点列には、空の配列を返す", () => {
    expect(sample([], 3)).toStrictEqual([]);
  });
});
