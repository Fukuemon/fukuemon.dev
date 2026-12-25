import { describe, expect, it } from "vitest";
import { MAX_MARGINS, marginBoxes, splitBox } from "./scroll-margin.logic";

const box = (top: number) => ({ left: 20, top, width: 300, height: 40 });

describe("marginBoxes", () => {
  it("範囲を左右に 10px、上下に 6px 広げる", () => {
    expect(marginBoxes([box(100)], 800)).toStrictEqual([
      { left: 10, top: 94, width: 320, height: 52 },
    ]);
  });

  it("画面から 200px より離れた範囲は描かない", () => {
    expect(marginBoxes([box(-241), box(-240), box(1000), box(1001)], 800)).toHaveLength(2);
  });

  it("8 個を越える範囲は、後ろから描かない", () => {
    const boxes = Array.from({ length: MAX_MARGINS + 3 }, (_, i) => box(i * 50));
    expect(marginBoxes(boxes, 800).map(({ top }) => top)).toStrictEqual(
      boxes.slice(0, MAX_MARGINS).map(({ top }) => top - 6),
    );
  });
});

describe("splitBox", () => {
  it("間の位置で、範囲を分ける", () => {
    expect(splitBox({ left: 0, top: 0, width: 10, height: 100 }, [[40, 60]])).toStrictEqual([
      { left: 0, top: 0, width: 10, height: 40 },
      { left: 0, top: 60, width: 10, height: 40 },
    ]);
  });

  it("作品が 10 件のときは、4 件目と 7 件目の後の間で、範囲が 3 つに分かれる", () => {
    const itemHeight = 300;
    const gapHeight = 320;
    const gapAfter = (count: number, before: number): [number, number] => {
      const start = count * itemHeight + before * gapHeight;
      return [start, start + gapHeight];
    };
    const list = { left: 0, top: 0, width: 600, height: 10 * itemHeight + 2 * gapHeight };

    expect(
      splitBox(list, [gapAfter(4, 0), gapAfter(7, 1)]).map(({ top, height }) => [top, height]),
    ).toStrictEqual([
      [0, 4 * itemHeight],
      [4 * itemHeight + gapHeight, 3 * itemHeight],
      [7 * itemHeight + 2 * gapHeight, 3 * itemHeight],
    ]);
  });

  it("間が無ければ、そのまま返す", () => {
    expect(splitBox(box(0), [])).toStrictEqual([box(0)]);
  });
});
