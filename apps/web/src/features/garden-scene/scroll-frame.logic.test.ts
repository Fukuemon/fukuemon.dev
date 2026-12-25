import { describe, expect, it } from "vitest";
import {
  initialSlowState,
  shouldSkipIdleFrame,
  slowPixelScale,
  stepSlowState,
  type SlowState,
} from "./scroll-frame.logic";

function feed(start: SlowState, gapMs: number, count: number): { state: SlowState; drops: number } {
  let state = start;
  let drops = 0;
  for (let i = 0; i < count; i++) {
    const result = stepSlowState(state, gapMs, true, false);
    state = result.state;
    if (result.downgraded) drops++;
  }
  return { state, drops };
}

describe("slowPixelScale", () => {
  it("段階 0、1、2 に対して 1、0.8、0.6 を返す", () => {
    expect([slowPixelScale(0), slowPixelScale(1), slowPixelScale(2)]).toStrictEqual([1, 0.8, 0.6]);
  });
});

describe("stepSlowState", () => {
  it("平均が 34ms を超えると 0.8 倍、0.6 倍の順に下がり、2 回より多くは下がらない", () => {
    const first = feed(initialSlowState(), 60, 15);
    const second = feed(first.state, 60, 15);
    const third = feed(second.state, 60, 30);
    expect({
      first: [first.state.level, first.drops],
      second: [second.state.level, second.drops],
      third: [third.state.level, third.drops],
    }).toStrictEqual({
      first: [1, 1],
      second: [2, 1],
      third: [2, 0],
    });
  });

  it("下がった後に速くなっても、元の段階には戻らない", () => {
    const dropped = feed(initialSlowState(), 60, 15).state;
    const recovered = feed(dropped, 16, 100);
    expect([recovered.state.level, recovered.drops]).toStrictEqual([1, 0]);
  });

  it("動きが無い間、アニメーションがオフの間、400ms 以上の間隔は平均に入れない", () => {
    const initial = initialSlowState();
    expect([
      stepSlowState(initial, 60, false, false),
      stepSlowState(initial, 60, true, true),
      stepSlowState(initial, 400, true, false),
      stepSlowState(initial, 0, true, false),
    ]).toStrictEqual(Array.from({ length: 4 }, () => ({ state: initial, downgraded: false })));
  });
});

describe("shouldSkipIdleFrame", () => {
  it("カメラが止まっている間は、前の描画から 30ms 未満のコマを飛ばす", () => {
    expect([
      shouldSkipIdleFrame(true, false, 1016, 1000),
      shouldSkipIdleFrame(true, false, 1029, 1000),
      shouldSkipIdleFrame(true, false, 1030, 1000),
    ]).toStrictEqual([true, true, false]);
  });

  it("カメラが動くときと初回の描画は飛ばさない", () => {
    expect([
      shouldSkipIdleFrame(true, true, 1016, 1000),
      shouldSkipIdleFrame(false, false, 1016, 1000),
      shouldSkipIdleFrame(true, false, 1016, 0),
    ]).toStrictEqual([false, false, false]);
  });
});
