import { describe, expect, it } from "vitest";
import {
  createRockGeometry,
  createTubeGeometry,
  type TubeGeometryResult,
} from "./ink-geometry.adapter";

describe("ink-geometry.adapter", () => {
  it("createRockGeometry は頂点と法線を持つ BufferGeometry を返す", () => {
    const geo = createRockGeometry(4, [0.54, 0.4, 0.42], { detail: 2, cuts: 6 });
    expect(geo.getAttribute("position").count).toBeGreaterThan(0);
    expect(geo.getAttribute("normal").count).toBe(geo.getAttribute("position").count);
    geo.dispose();
  });

  it("createTubeGeometry は頂点・UV・法線・中心曲線を返す", () => {
    const result: TubeGeometryResult = createTubeGeometry(
      [
        [0, 0, 0],
        [0.15, 1.2, 0],
        [0.6, 2.4, -0.05],
      ],
      0.15,
      0.06,
      { segments: 8, radialSegments: 6, seed: 7 },
    );
    expect(result.geometry.getAttribute("position").count).toBe(9 * 6);
    expect(result.geometry.getAttribute("uv").count).toBe(9 * 6);
    expect(result.geometry.getAttribute("normal").count).toBe(9 * 6);
    expect(result.curve.getPoint(0).y).toBeCloseTo(0, 6);
    result.geometry.dispose();
  });
});
