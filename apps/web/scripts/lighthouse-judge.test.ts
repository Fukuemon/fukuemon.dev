import { describe, expect, it } from "vitest";
import { type Conditions, isAdrConditions, judge, medians, type Row } from "./lighthouse-judge.ts";

const row = (score: number, lcp: number, lcpIsFcp = false): Row => ({
  score,
  fcp: 1500,
  lcp,
  tbt: 180,
  si: 1500,
  cls: 0,
  lcpIsFcp,
});
const fixed = { fcp: 1500, tbt: 180, si: 1500, cls: 0 };

describe("medians", () => {
  it("奇数の回は、中央の値を返す", () => {
    expect(medians([row(93, 2900), row(91, 2800), row(92, 2850)])).toStrictEqual({
      score: 92,
      lcp: 2850,
      ...fixed,
    });
  });

  it("偶数の回は、中央の 2 つの値の平均を返す", () => {
    expect(medians([row(91, 2800), row(92, 2820), row(93, 2840), row(94, 2900)])).toStrictEqual({
      score: 92.5,
      lcp: 2830,
      ...fixed,
    });
  });

  it("回が無いときは null を返す", () => {
    expect(medians([])).toBeNull();
  });
});

describe("judge", () => {
  it("lcpIsFcp の回を、ほかの回と同じく中央値に含める", () => {
    const rows = [row(97, 1500, true), row(91, 2800), row(92, 2820)];
    expect(judge(rows)).toStrictEqual({ median: { score: 92, lcp: 2800, ...fixed } });
  });

  it("全ての回が lcpIsFcp でも、中央値を出す", () => {
    const rows = [row(83, 902, true), row(81, 911, true), row(82, 901, true)];
    expect(judge(rows)).toStrictEqual({ median: { score: 82, lcp: 902, ...fixed } });
  });
});

const adr: Conditions = { visit: "second", gpu: "metal", throttling: "simulate", runs: 5 };

describe("isAdrConditions", () => {
  it("庭を出すトップと庭を出さないトップの、apps/web/adr/top-lighthouse-measurement.md の条件で true を返す", () => {
    expect(isAdrConditions(adr)).toBe(true);
    expect(isAdrConditions({ ...adr, visit: "reduced-motion" })).toBe(true);
  });

  it.each([{ visit: "first" }, { gpu: "swiftshader" }, { throttling: "devtools" }, { runs: 3 }])(
    "条件が 1 つ違うとき（%o）は false を返す",
    (diff) => {
      expect(isAdrConditions({ ...adr, ...diff })).toBe(false);
    },
  );
});
