import { describe, expect, it } from "vitest";

import { floatOffset } from "./float-offset.logic";

const base = { anchorTop: 600, left: 300, right: 370, height: 24, gap: 12 };
const row = (top: number, bottom: number, left = 0, right = 390) => ({ left, right, top, bottom });

describe("floatOffset", () => {
  it("行が無ければ、基準の線から gap だけ上に置くこと", () => {
    expect(floatOffset({ ...base, rows: [] })).toBe(12);
  });

  it("下端の行があれば、行の上端から gap だけ上に置くこと", () => {
    expect(floatOffset({ ...base, rows: [row(556, 600)] })).toBe(56);
  });

  it("上げた先に別の行があれば、その上まで上げること", () => {
    expect(floatOffset({ ...base, rows: [row(556, 600), row(520, 550)] })).toBe(92);
  });

  it("基準の線より下の行と、横が重ならない行は、避けないこと", () => {
    expect(floatOffset({ ...base, rows: [row(600, 648), row(560, 600, 0, 200)] })).toBe(12);
  });
});
