import {
  type BufferGeometry,
  CanvasTexture,
  DataTexture,
  Group,
  Mesh,
  ShaderMaterial,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";
import { createInkColor, type InkToolkit } from "./ink/ink-materials.adapter";
import { INK_DEFAULT_COLORS } from "./ink/scene-colors.logic";
import { SCROLL_POND } from "./garden-layout.logic";
import { createScrollPond } from "./garden-terrain.adapter";
import { drainSteps } from "./ink/steps.logic";

function makeStubToolkit(): InkToolkit {
  const paper = () => ({ value: createInkColor(INK_DEFAULT_COLORS.paper) });
  const number = () => ({ value: 0 });
  return {
    uniforms: {
      uN: { value: new DataTexture() },
      uAtlas: { value: new CanvasTexture() },
      uPaper: paper(),
      uInk: paper(),
      uMist: paper(),
      uWhite: paper(),
      uGlow: paper(),
      uGlowA: number(),
      uDark: number(),
      uSun: { value: new Vector3() },
      uFog: number(),
      uTint: number(),
      uSnow: number(),
      uTime: number(),
      uPx: number(),
    },
    createPaperMaterial: () => new ShaderMaterial(),
    createSolidMaterial: () => new ShaderMaterial(),
    createInkedMesh: (geometry: BufferGeometry, material: ShaderMaterial): Group =>
      new Group().add(new Mesh(geometry, material)),
    createStrokeMesh: () => new Mesh(),
    createLeafMesh: () => new Mesh(),
    dispose: () => {},
  };
}

describe("createScrollPond", () => {
  it("縁の石の中心を、池の楕円の外側で、縁から 0.16 m 広げた楕円までに置く", () => {
    const pond = drainSteps(createScrollPond(makeStubToolkit(), new ShaderMaterial(), "day"));
    const rocks = pond.children.filter((child) => child instanceof Group);
    const radius = (x: number, z: number, margin: number) =>
      Math.hypot(
        (x - SCROLL_POND.x) / (SCROLL_POND.rx + margin),
        (z - SCROLL_POND.z) / (SCROLL_POND.rz + margin),
      );

    expect(rocks.length).toBeGreaterThan(0);
    for (const { position } of rocks) {
      expect(radius(position.x, position.z, 0)).toBeGreaterThan(1);
      expect(radius(position.x, position.z, 0.16)).toBeLessThanOrEqual(1 + 1e-9);
    }
  });
});
