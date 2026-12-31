import { describe, expect, it } from "vitest";
import { startScrollTrack, trackScroll } from "./scroll-direction.logic";

const directions = (...ys: number[]) => {
  let track = startScrollTrack(100);
  return ys.map((y) => {
    const next = trackScroll(track, y);
    track = next.track;
    return next.direction;
  });
};

describe("trackScroll", () => {
  it("同じ向きに 8px 進むまでは向きを返さない", () => {
    expect(directions(104, 107, 108, 109)).toStrictEqual([null, null, "down", "down"]);
    expect(directions(96, 92)).toStrictEqual([null, "up"]);
  });

  it("8px 未満の往復では向きを返さない", () => {
    expect(directions(107, 100, 107, 100)).toStrictEqual([null, null, null, null]);
  });

  it("向きが変わると距離を数え直す", () => {
    expect(directions(120, 115, 112)).toStrictEqual(["down", null, "up"]);
  });

  it("動いていないときは向きを返さない", () => {
    expect(directions(120, 120)).toStrictEqual(["down", null]);
  });
});
