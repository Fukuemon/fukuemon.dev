import { describe, expect, it } from "vitest";
import { CAM0, DESIGN, GATE_Z, STEP_R, STEPS, WALL } from "../../domain/layout";
import { present } from "../../shared/lib/present.logic";
import { introFov } from "./garden-camera.logic";
import {
  SCROLL_BRIDGE,
  SCROLL_POND,
  SCROLL_SAND,
  SCROLL_STEPS,
  SCROLL_WALL_SEGMENTS,
  advanceSimTime,
  bridgeAlong,
  bridgeDeckHeight,
  generateBridgeDeckPositions,
  isInSand,
  isInSandIsleRing,
  isOnBridge,
  parseScrollView,
  rockGroundY,
  scrollCameraPose,
  steppingStoneRadius,
  wallSegmentTransform,
} from "./scroll-garden-layout.logic";

describe("SCROLL_STEPS と SCROLL_WALL_SEGMENTS", () => {
  it("飛び石の先頭 8 個は domain/layout.ts の STEPS と座標・基準半径が一致し、9 個目以降は範囲内でゆらぐ", () => {
    expect(SCROLL_STEPS.slice(0, STEPS.length)).toStrictEqual(STEPS);
    expect(SCROLL_STEPS.length).toBeGreaterThan(STEPS.length);
    for (let index = 0; index < STEPS.length; index++) {
      expect(steppingStoneRadius(index)).toBe(STEP_R);
    }
    const extraRadii = new Set<number>();
    for (let index = STEPS.length; index < SCROLL_STEPS.length; index++) {
      const radius = steppingStoneRadius(index);
      expect(radius).toBeGreaterThanOrEqual(STEP_R * 0.9);
      expect(radius).toBeLessThanOrEqual(STEP_R * 1.15);
      extraRadii.add(radius);
    }
    expect(extraRadii.size).toBeGreaterThanOrEqual(2);
  });

  it("門の左右の塀は WALL.x0 から WALL.x1 まで GATE_Z に左右対称に並ぶ", () => {
    const left = present(SCROLL_WALL_SEGMENTS[0]);
    const right = present(SCROLL_WALL_SEGMENTS[1]);
    expect(left).toMatchObject({ ax: -WALL.x0, az: GATE_Z, bx: -WALL.x1, bz: GATE_Z });
    expect(right).toMatchObject({ ax: WALL.x0, az: GATE_Z, bx: WALL.x1, bz: GATE_Z });
    expect(SCROLL_WALL_SEGMENTS).toHaveLength(5);
  });

  it("wallSegmentTransform は長さと回転角と筆線分割数を返す", () => {
    const right = wallSegmentTransform(present(SCROLL_WALL_SEGMENTS[1]));
    expect(right.length).toBeCloseTo(WALL.x1 - WALL.x0, 6);
    expect(right.angle).toBeCloseTo(0, 6);
    expect(right.strokeCount).toBe(3);

    const short = wallSegmentTransform({ ax: 0, az: 0, bx: 0, bz: -3, seed: 1 });
    expect(short.length).toBeCloseTo(3, 6);
    expect(short.angle).toBeCloseTo(Math.PI / 2, 6);
    expect(short.strokeCount).toBe(2);
  });
});

describe("parseScrollView と scrollCameraPose", () => {
  it("URL の view パラメータを検証し、未指定と想定外は gate にする", () => {
    expect(parseScrollView("")).toBe("gate");
    expect(parseScrollView("?garden=scroll&view=gate")).toBe("gate");
    expect(parseScrollView("?garden=scroll&view=sand")).toBe("sand");
    expect(parseScrollView("?garden=scroll&view=pond")).toBe("pond");
    expect(parseScrollView("?garden=scroll&view=unknown")).toBe("gate");
  });

  it("gate は CAM0 と introFov を返し、sand と pond は縦横で画角を切り替える", () => {
    expect(scrollCameraPose("gate", DESIGN.w, DESIGN.h)).toStrictEqual({
      position: CAM0.pos,
      yaw: 0,
      pitch: 0,
      fov: introFov(DESIGN.w, DESIGN.h),
    });
    expect(scrollCameraPose("sand", 1280, 800).fov).toBe(55);
    expect(scrollCameraPose("sand", 375, 812).fov).toBe(68);
    expect(scrollCameraPose("pond", 1280, 800).fov).toBe(55);
    expect(scrollCameraPose("pond", 375, 812).fov).toBe(68);
  });
});

describe("橋・砂紋・石の幾何計算", () => {
  it("橋の中心で反りが最大になり、両端で地面に近い高さへ下がる", () => {
    expect(bridgeAlong(SCROLL_BRIDGE.x, SCROLL_BRIDGE.z)).toStrictEqual([0, 0]);
    expect(isOnBridge(SCROLL_BRIDGE.x, SCROLL_BRIDGE.z)).toBe(true);
    expect(isOnBridge(0, 0)).toBe(false);
    expect(isOnBridge(SCROLL_BRIDGE.x, SCROLL_BRIDGE.z, SCROLL_BRIDGE.w)).toBe(false);

    const centerY = bridgeDeckHeight(0);
    const edgeY = bridgeDeckHeight(SCROLL_BRIDGE.half);
    expect(centerY).toBeCloseTo(SCROLL_BRIDGE.h + 0.06, 6);
    expect(edgeY).toBeCloseTo(0.06, 6);
    expect(centerY).toBeGreaterThan(edgeY);
  });

  it("橋の床ジオメトリは 26 区間 × 4 面 × 2 三角形分の有限頂点を生成する", () => {
    const positions = generateBridgeDeckPositions();
    expect(positions.length).toBe(26 * 4 * 6 * 3);
    expect(positions.every((v) => Number.isFinite(v))).toBe(true);
  });

  it("枯山水の砂場と石の島の輪を内外判定でき、石の埋め込み高さを計算できる", () => {
    expect(isInSand(SCROLL_SAND.x, SCROLL_SAND.z)).toBe(true);
    expect(isInSand(SCROLL_POND.x, SCROLL_POND.z)).toBe(false);
    expect(isInSand(SCROLL_SAND.x + SCROLL_SAND.rx * 1.1, SCROLL_SAND.z, 1.2)).toBe(true);

    expect(isInSandIsleRing(8.85, -10.95, 5, 0.17)).toBe(true);
    expect(isInSandIsleRing(0, 0, 5, 0.17)).toBe(false);

    expect(rockGroundY(0.4)).toBeCloseTo(0.24, 6);
    expect(rockGroundY(1.0, 0.2)).toBeCloseTo(0.68, 6);
  });
});

describe("advanceSimTime", () => {
  it.each([
    ["アニメーションがオンなら、時刻を進める", 3, false, 3.5],
    ["アニメーションを途中でオフにすると、その時刻で止める", 3.5, true, 3.5],
  ])("%s", (_name, seconds, paused, expected) => {
    expect(advanceSimTime(seconds, 0.5, paused)).toBe(expected);
  });
});
