import { describe, expect, it } from "vitest";
import {
  easeInOut,
  enterProgress,
  entering,
  followRate,
  frameDelta,
  introFov,
  pixelRatio,
  skipsFrame,
  stationDistance,
  stationFov,
  wrapStation,
} from "./garden-camera.logic";
import { INTRO } from "../../domain/intro-timing";
import { DESIGN } from "../../domain/layout";

describe("easeInOut", () => {
  it("0 で 0、0.5 で 0.5、1 で 1 を返す", () => {
    expect([easeInOut(0), easeInOut(0.5), easeInOut(1)]).toStrictEqual([0, 0.5, 1]);
  });

  it("始めはゆっくり進む", () => {
    expect(easeInOut(0.1)).toBeLessThan(0.1);
  });
});

describe("stationFov", () => {
  it("縦長の画面は 62 度、横長の画面は 46 度にする", () => {
    expect([stationFov(true), stationFov(false)]).toStrictEqual([62, 46]);
  });
});

describe("pixelRatio", () => {
  it("縦長の画面は 1.25、横長の画面は 1.5 までにする", () => {
    expect([pixelRatio(3, true), pixelRatio(3, false), pixelRatio(1, false)]).toStrictEqual([
      1.25, 1.5, 1,
    ]);
  });

  it("端末の倍率が 0 のときは 1 にする", () => {
    expect(pixelRatio(0, false)).toBe(1);
  });
});

describe("stationDistance", () => {
  it("小さな和紙でも、2.1 m より近づかない", () => {
    expect(stationDistance({ w: 0.1, h: 0.1 }, 16 / 9, 46, false)).toBe(2.1);
  });

  it("縦長の画面は、和紙の幅が画面の 88% に収まる距離にする", () => {
    const t2 = 2 * Math.tan((62 * Math.PI) / 360);
    expect(stationDistance({ w: 4, h: 1 }, 0.5, 62, true)).toBeCloseTo(4 / 0.88 / (t2 * 0.5));
  });

  it("背の高い和紙は、高さが画面の 65% に収まる距離にする", () => {
    const t2 = 2 * Math.tan((46 * Math.PI) / 360);
    expect(stationDistance({ w: 0.5, h: 5 }, 16 / 9, 46, false)).toBeCloseTo(5 / 0.65 / t2);
  });
});

describe("introFov", () => {
  it("16:9 の画面では、設計の画角と同じにする", () => {
    expect(introFov(1600, 900)).toBeCloseTo(DESIGN.fov);
  });

  it("16:9 より横長の画面では、幅に合わせて切り取り、画角を狭くする", () => {
    expect(introFov(2400, 900)).toBeLessThan(DESIGN.fov);
  });

  it("縦長の画面では、SVG を幅の 1.25 倍にした切り取り方にする", () => {
    const tan = Math.tan((DESIGN.fov * Math.PI) / 360);
    const expected = (Math.atan((tan * 800) / ((400 * 1.25 * 9) / 16)) * 360) / Math.PI;
    expect(introFov(400, 800)).toBeCloseTo(expected);
  });
});

describe("enterProgress", () => {
  it("色を差し始めた時刻では、移動も淡彩も 0 である", () => {
    expect(enterProgress(0)).toStrictEqual({ move: 0, tint: 0 });
  });

  it("移動と淡彩の長さを過ぎたら、どちらも 1 である", () => {
    expect(enterProgress(INTRO.move0 + INTRO.move)).toStrictEqual({ move: 1, tint: 1 });
  });

  it("淡彩は INTRO.tint0 から、移動は INTRO.move0 から進み始める", () => {
    const p = enterProgress(INTRO.move0);
    expect({ move: p.move, tinting: p.tint > 0 }).toStrictEqual({ move: 0, tinting: true });
  });
});

describe("entering", () => {
  it("カメラが止まる時刻の前だけ true を返す", () => {
    const end = INTRO.move0 + INTRO.move;
    expect([entering(end - 1), entering(end)]).toStrictEqual([true, false]);
  });
});

describe("wrapStation", () => {
  it("範囲の外の番号を、反対の端へ回す", () => {
    expect([wrapStation(-1, 3), wrapStation(3, 3), wrapStation(1, 3)]).toStrictEqual([2, 0, 1]);
  });
});

describe("frameDelta", () => {
  it("前のフレームが無いときは 16 ms とする", () => {
    expect(frameDelta(500, 0)).toBe(16);
  });

  it("前のフレームから間が空いたときは 100 ms までにする", () => {
    expect([frameDelta(1030, 1000), frameDelta(2000, 1000)]).toStrictEqual([30, 100]);
  });
});

describe("followRate", () => {
  it("止めている間は、すぐ目標に移す", () => {
    expect(followRate(16, true)).toBe(1);
  });

  it("動かす間は、時間とともに目標へ近づく割合を返す", () => {
    expect(followRate(260, false)).toBeCloseTo(1 - Math.exp(-1));
  });
});

describe("skipsFrame", () => {
  it("舞う物だけが動く間は、15 ms 未満の間隔のフレームを飛ばす", () => {
    expect([skipsFrame(true, 1010, 1000), skipsFrame(true, 1015, 1000)]).toStrictEqual([
      true,
      false,
    ]);
  });

  it("カメラが動く間は、フレームを飛ばさない", () => {
    expect(skipsFrame(false, 1001, 1000)).toBe(false);
  });
});
