import { describe, expect, it } from "vitest";
import { SCROLL_POND } from "./garden-layout.logic";
import { acceptsPress, exceedsSlop, pressedPoint, type PressStart } from "./garden-press.logic";
import { scrollPose } from "./scroll-camera.logic";

const START: PressStart = {
  x: 100,
  y: 100,
  pointerType: "mouse",
  popoverOpen: false,
  blocked: false,
};

describe("acceptsPress", () => {
  it.each([
    ["押し始めの無い click", null, 100, false],
    ["動かさない click", START, 100, true],
    ["popover が開いていた", { ...START, popoverOpen: true }, 100, false],
    ["始点が反応しない要素の中", { ...START, blocked: true }, 100, false],
    ["マウスが 3px 動いた", START, 103, true],
    ["マウスが 3px を超えて動いた", START, 104, false],
    ["タッチが 10px 動いた", { ...START, pointerType: "touch" }, 110, true],
    ["タッチが 10px を超えて動いた", { ...START, pointerType: "touch" }, 111, false],
    ["ペンが 10px 動いた", { ...START, pointerType: "pen" }, 110, true],
  ] as const)("%s とき、押す操作にするかが合う", (_, start, x, accepted) => {
    expect(acceptsPress(start, { x, y: 100 })).toBe(accepted);
  });
});

describe("exceedsSlop", () => {
  it.each([
    ["mouse", 103, false],
    ["mouse", 104, true],
    ["touch", 110, false],
    ["touch", 111, true],
  ] as const)("%s が x=%d にある場合、超えたかの判定が合う", (pointerType, x, exceeded) => {
    expect(exceedsSlop({ ...START, pointerType }, { x, y: 100 })).toBe(exceeded);
  });
});

describe("pressedPoint", () => {
  const view = { width: 960, height: 540, wide: true };
  /** 巻末で、池が見えている点 */
  const at = { x: 560, y: 410 };

  it("姿勢が無ければ反応しない", () => {
    expect(pressedPoint(null, view, at)).toBeNull();
  });

  it("池の上は、地面の点を返す", () => {
    const point = pressedPoint(scrollPose(3, view), view, at);

    expect(point && Math.abs(point.x - SCROLL_POND.x) < SCROLL_POND.rx).toBe(true);
  });

  it("空を指すときは反応しない", () => {
    expect(pressedPoint(scrollPose(3, view), view, { x: 480, y: 0 })).toBeNull();
  });
});
