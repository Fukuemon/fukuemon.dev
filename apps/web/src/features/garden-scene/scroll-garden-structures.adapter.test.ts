import {
  Box3,
  BufferGeometry,
  Group,
  Mesh,
  PerspectiveCamera,
  ShaderMaterial,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";
import { CAM0, DESIGN, GATE, project } from "../../domain/layout";
import { present } from "../../shared/lib/present.logic";
import { type StrokeBufferData } from "./ink-strokes.logic";
import { SCROLL_BRIDGE, SCROLL_WALL_SEGMENTS } from "./scroll-garden-layout.logic";
import {
  createScrollBridge,
  createScrollGate,
  createScrollWalls,
  type ScrollStructureMaterials,
} from "./scroll-garden-structures.adapter";

function makeStubMaterials(): ScrollStructureMaterials {
  const mat = () => new ShaderMaterial();
  return {
    wood: mat(),
    woodAcross: mat(),
    roof: mat(),
    plaster: mat(),
    door: mat(),
    cap: mat(),
    bridge: mat(),
  };
}

function makeStubToolkit() {
  const strokeMaterial = new ShaderMaterial();
  return {
    createInkedMesh(geometry: BufferGeometry, material: ShaderMaterial): Group {
      const group = new Group();
      group.add(new Mesh(geometry, material), new Mesh(geometry, new ShaderMaterial()));
      return group;
    },
    createStrokeMesh(data: StrokeBufferData): Mesh {
      const geometry = new BufferGeometry();
      geometry.setIndex([...data.indices]);
      return new Mesh(geometry, strokeMaterial);
    },
  };
}

function projectToScreen(point: Vector3, camera: PerspectiveCamera): readonly [number, number] {
  const ndc = point.clone().project(camera);
  return [((ndc.x + 1) / 2) * DESIGN.w, ((1 - ndc.y) / 2) * DESIGN.h];
}

describe("createScrollGate 門柱の投影検証", () => {
  it("立体の門の柱を最初のカメラ（CAM0・DESIGN）で投影した位置が domain/layout.ts の project と 1px 以内で一致する", () => {
    const gate = createScrollGate(makeStubToolkit(), makeStubMaterials());
    gate.group.updateMatrixWorld(true);

    const camera = new PerspectiveCamera(DESIGN.fov, DESIGN.w / DESIGN.h, 0.05, 420);
    camera.position.set(CAM0.pos[0], CAM0.pos[1], CAM0.pos[2]);
    camera.lookAt(CAM0.look[0], CAM0.look[1], CAM0.look[2]);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();

    expect(gate.posts).toHaveLength(GATE.posts.length);

    GATE.posts.forEach((postBox, index) => {
      const [x, y, z, w, h] = postBox;
      const postGroup = present(gate.posts[index]);
      const worldCenter = new Vector3();
      postGroup.getWorldPosition(worldCenter);

      const [screenCenterX, screenCenterY] = projectToScreen(worldCenter, camera);
      const [expectedCenterX, expectedCenterY] = project([x, y, z]);
      expect(Math.abs(screenCenterX - expectedCenterX)).toBeLessThanOrEqual(1);
      expect(Math.abs(screenCenterY - expectedCenterY)).toBeLessThanOrEqual(1);

      const bounds = new Box3().setFromObject(postGroup);
      const topPoint = new Vector3(worldCenter.x, bounds.max.y, worldCenter.z);
      const bottomPoint = new Vector3(worldCenter.x, bounds.min.y, worldCenter.z);
      const [screenTopX, screenTopY] = projectToScreen(topPoint, camera);
      const [expectedTopX, expectedTopY] = project([x, y + h / 2, z]);
      expect(Math.abs(screenTopX - expectedTopX)).toBeLessThanOrEqual(1);
      expect(Math.abs(screenTopY - expectedTopY)).toBeLessThanOrEqual(1);

      const [screenBottomX, screenBottomY] = projectToScreen(bottomPoint, camera);
      const [expectedBottomX, expectedBottomY] = project([x, y - h / 2, z]);
      expect(Math.abs(screenBottomX - expectedBottomX)).toBeLessThanOrEqual(1);
      expect(Math.abs(screenBottomY - expectedBottomY)).toBeLessThanOrEqual(1);

      const leftEdge = new Vector3(worldCenter.x - w / 2, worldCenter.y, worldCenter.z);
      const rightEdge = new Vector3(worldCenter.x + w / 2, worldCenter.y, worldCenter.z);
      const [screenLeftX] = projectToScreen(leftEdge, camera);
      const [expectedLeftX] = project([x - w / 2, y, z]);
      const [screenRightX] = projectToScreen(rightEdge, camera);
      const [expectedRightX] = project([x + w / 2, y, z]);
      expect(Math.abs(screenLeftX - expectedLeftX)).toBeLessThanOrEqual(1);
      expect(Math.abs(screenRightX - expectedRightX)).toBeLessThanOrEqual(1);
    });
  });
});

describe("createScrollWalls と createScrollBridge", () => {
  it("塀は 5 区間すべてを本体・笠木・筆線の組で構築する", () => {
    const walls = createScrollWalls(makeStubToolkit(), makeStubMaterials());
    expect(walls.children).toHaveLength(SCROLL_WALL_SEGMENTS.length);
    for (const child of walls.children) {
      expect(child.children).toHaveLength(3);
    }
  });

  it("橋は SCROLL_BRIDGE の位置と向きに床・欄干柱・橋脚・筆線を組む", () => {
    const bridge = createScrollBridge(makeStubToolkit(), makeStubMaterials());
    expect(bridge.position.x).toBe(SCROLL_BRIDGE.x);
    expect(bridge.position.z).toBe(SCROLL_BRIDGE.z);
    expect(bridge.rotation.y).toBeCloseTo(-Math.atan2(SCROLL_BRIDGE.dz, SCROLL_BRIDGE.dx), 6);
    expect(bridge.children).toHaveLength(1 + 14 + 4 + 1);
  });
});
