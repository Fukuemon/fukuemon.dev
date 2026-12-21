import { describe, expect, it } from "vitest";
import { panelPlacement } from "./panel-placement.logic";

const wide = { width: 1280, height: 800 };

describe("panelPlacement", () => {
  it("面の下端を歯車の 8px 上に、右端を歯車の右端にそろえる", () => {
    expect(panelPlacement({ top: 740, right: 1260 }, wide, 16)).toStrictEqual({
      bottom: 68,
      right: 20,
      maxInlineSize: 1248,
      maxBlockSize: 716,
    });
  });

  it("歯車が画面の右端に接するときは、右に 16px を残す", () => {
    expect(panelPlacement({ top: 740, right: 1280 }, wide, 16).right).toBe(16);
  });

  it("歯車が左に寄るときは、幅 320px の面の左端が画面の左から 16px になるよう右端を抑える", () => {
    expect(panelPlacement({ top: 740, right: 100 }, wide, 16).right).toBe(944);
  });

  it("面の幅を html の文字の大きさの 20 倍（20px なら 400px）にする", () => {
    expect(panelPlacement({ top: 740, right: 100 }, wide, 20).right).toBe(864);
  });

  it("狭い画面では、面を左右に 16px ずつ残して縮める", () => {
    expect(panelPlacement({ top: 600, right: 310 }, { width: 320, height: 640 }, 16)).toStrictEqual(
      {
        bottom: 48,
        right: 16,
        maxInlineSize: 288,
        maxBlockSize: 576,
      },
    );
  });
});
