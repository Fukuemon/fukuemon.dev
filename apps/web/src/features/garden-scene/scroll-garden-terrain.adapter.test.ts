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
import { createInkColor, type InkToolkit } from "./ink-materials.adapter";
import { INK_DEFAULT_COLORS } from "./scene-colors.logic";
import { SCROLL_POND } from "./scroll-garden-layout.logic";
import { createScrollPond } from "./scroll-garden-terrain.adapter";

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
    const pond = createScrollPond(makeStubToolkit(), new ShaderMaterial(), "day");
    const rocks = pond.children.filter((child) => child instanceof Group);
    const radius = (x: number, z: number, margin: number) =>
      Math.hypot(
        (x - SCROLL_POND.x) / (SCROLL_POND.rx + margin),
        (z - SCROLL_POND.z) / (SCROLL_POND.rz + margin),
      );

    expect(rocks.length).toBeGreaterThan(0);
    expect({
      inside: rocks.filter((r) => radius(r.position.x, r.position.z, 0) <= 1).length,
      outside: rocks.filter((r) => radius(r.position.x, r.position.z, 0.16) > 1 + 1e-9).length,
    }).toStrictEqual({ inside: 0, outside: 0 });
  });
});
