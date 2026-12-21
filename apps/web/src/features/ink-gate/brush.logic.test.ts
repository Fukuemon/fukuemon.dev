import { describe, expect, it } from "vitest";
import { brush } from "./brush.logic";
import { toStroke } from "./stroke.logic";

const line = [
  [0, 0],
  [10, 0],
] as const;

describe("brush", () => {
  it("add は、toStroke で作った線を溜める", () => {
    const B = brush(1);
    B.add("mid", line, { w: 3, a: 0.5, t0: 0, dur: 100 });
    expect(B.strokes).toStrictEqual([toStroke("mid", line, { w: 3, a: 0.5, t0: 0, dur: 100 })]);
  });

  it("add は筆の太さに応じて乱数を進め、後の線の位置を変える", () => {
    const needlesAfter = (w: number) => {
      const B = brush(1);
      B.add("mid", line, { w, a: 0.5, t0: 0, dur: 100 });
      B.needles(0, 0, 10, 0);
      return B.strokes.slice(1);
    };
    expect(needlesAfter(3)).not.toStrictEqual(needlesAfter(30));
  });
});
