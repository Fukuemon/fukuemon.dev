import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  PerspectiveCamera,
  Raycaster,
  ShaderMaterial,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";
import { CAM0, DESIGN, GATE, GATE_Z, WALL, project } from "../../domain/layout";
import { present } from "../../shared/lib/present.logic";
import { introFov } from "./garden-camera.logic";
import { type StrokeBufferData } from "./ink/ink-strokes.logic";
import { SCROLL_BRIDGE, SCROLL_WALL_SEGMENTS, bridgeDeckHeight } from "./garden-layout.logic";
import {
  createScrollBridge,
  createScrollGate,
  createScrollWalls,
  createStructureMaterials,
  type ScrollStructureMaterials,
} from "./garden-structures.adapter";
import { drainSteps } from "./ink/steps.logic";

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

describe("createStructureMaterials", () => {
  it("門の屋根と、梁と腕木の材だけを、均一に色を差す面にする", () => {
    const even: ShaderMaterial[] = [];
    const materials = createStructureMaterials({
      createSolidMaterial: (options) => {
        const material = new ShaderMaterial();
        if (options?.evenTint) even.push(material);
        return material;
      },
    });

    expect(new Set(even)).toStrictEqual(new Set([materials.woodAcross, materials.roof]));
  });
});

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
      geometry.setAttribute("position", new Float32BufferAttribute(data.positions, 3));
      geometry.setAttribute("aDir", new Float32BufferAttribute(data.directions, 3));
      geometry.setAttribute("aS", new Float32BufferAttribute(data.sizes, 4));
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
    const gate = drainSteps(createScrollGate(makeStubToolkit(), makeStubMaterials()));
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

      const leftEdge = new Vector3(bounds.min.x, worldCenter.y, worldCenter.z);
      const rightEdge = new Vector3(bounds.max.x, worldCenter.y, worldCenter.z);
      const [screenLeftX] = projectToScreen(leftEdge, camera);
      const [expectedLeftX] = project([x - w / 2, y, z]);
      const [screenRightX] = projectToScreen(rightEdge, camera);
      const [expectedRightX] = project([x + w / 2, y, z]);
      expect(Math.abs(screenLeftX - expectedLeftX)).toBeLessThanOrEqual(1);
      expect(Math.abs(screenRightX - expectedRightX)).toBeLessThanOrEqual(1);

      const postMesh = present(postGroup.children[0]);
      expect(postMesh).toBeInstanceOf(Mesh);
      if (!(postMesh instanceof Mesh)) return;
      const postGeometry: unknown = postMesh.geometry;
      expect(postGeometry).toBeInstanceOf(BufferGeometry);
      if (!(postGeometry instanceof BufferGeometry)) return;
      const positions: unknown = postGeometry.getAttribute("position");
      expect(positions).toBeInstanceOf(BufferAttribute);
      if (!(positions instanceof BufferAttribute)) return;
      const midSectionScreenXs: number[] = [];
      const midSectionWorldXs: number[] = [];
      const vertex = new Vector3();
      for (let i = 0; i < positions.count; i++) {
        vertex.fromBufferAttribute(positions, i).applyMatrix4(postMesh.matrixWorld);
        if (Math.abs(vertex.y - worldCenter.y) < 1e-4) {
          midSectionWorldXs.push(vertex.x);
          const [sx] = projectToScreen(vertex, camera);
          midSectionScreenXs.push(sx);
        }
      }
      expect(midSectionWorldXs.length).toBeGreaterThan(0);
      const minWorldPoint = new Vector3(
        Math.min(...midSectionWorldXs),
        worldCenter.y,
        worldCenter.z,
      );
      const maxWorldPoint = new Vector3(
        Math.max(...midSectionWorldXs),
        worldCenter.y,
        worldCenter.z,
      );
      const [screenVertexLeftX] = projectToScreen(minWorldPoint, camera);
      const [screenVertexRightX] = projectToScreen(maxWorldPoint, camera);
      expect(Math.abs(screenVertexLeftX - expectedLeftX)).toBeLessThanOrEqual(1);
      expect(Math.abs(screenVertexRightX - expectedRightX)).toBeLessThanOrEqual(1);
      expect(Math.abs(Math.min(...midSectionScreenXs) - expectedLeftX)).toBeLessThanOrEqual(1);
      expect(Math.abs(Math.max(...midSectionScreenXs) - expectedRightX)).toBeLessThanOrEqual(1);
    });
  });

  it("門の左右の扉を、x を反転した同じ高さと奥行きの位置に、同じ大きさで置く", () => {
    const materials = makeStubMaterials();
    const gate = drainSteps(createScrollGate(makeStubToolkit(), materials));

    const doors = gate.group.children.filter(
      (child): child is Mesh => child instanceof Mesh && child.material === materials.door,
    );
    expect(doors).toHaveLength(2);

    const [left, right] = doors.map((door) => {
      door.geometry.computeBoundingBox();
      return { position: door.position, size: present(door.geometry.boundingBox) };
    });
    const a = present(left);
    const b = present(right);
    expect(a.position.x).not.toBe(0);
    expect(a.position.toArray()).toStrictEqual([-b.position.x, b.position.y, b.position.z]);
    expect(a.size).toStrictEqual(b.size);
  });

  it("門の腕木先端位置で、傾斜屋根板の下面が腕木上面以下で隙間なく接する", () => {
    const materials = makeStubMaterials();
    const gate = drainSteps(createScrollGate(makeStubToolkit(), materials));
    gate.group.updateMatrixWorld(true);

    const roofMeshes = gate.group.children.filter(
      (child): child is Mesh => child instanceof Mesh && child.material === materials.roof,
    );
    expect(roofMeshes).toHaveLength(2);

    const firstArm = present(GATE.arms[0]);
    const armMesh = present(
      gate.group.children.find(
        (child): child is Mesh =>
          child instanceof Mesh &&
          child.material === materials.woodAcross &&
          Math.abs(child.position.x - firstArm[0]) < 0.001 &&
          Math.abs(child.position.z - firstArm[2]) < 0.001 &&
          Math.abs(child.position.y - firstArm[1]) < firstArm[4] / 2,
      ),
    );
    const armTopY = new Box3().setFromObject(armMesh).max.y;
    const armBottomY = firstArm[1] - firstArm[4] / 2;
    const armHalfDepth = firstArm[5] / 2;

    for (const roofMesh of roofMeshes) {
      roofMesh.geometry.computeBoundingBox();
      const localBox = present(roofMesh.geometry.boundingBox);
      const tipSide = roofMesh.position.z >= GATE_Z ? 1 : -1;
      const tipZ = GATE_Z + tipSide * armHalfDepth;

      const bottomA = new Vector3(0, localBox.min.y, localBox.min.z).applyMatrix4(
        roofMesh.matrixWorld,
      );
      const bottomB = new Vector3(0, localBox.min.y, localBox.max.z).applyMatrix4(
        roofMesh.matrixWorld,
      );
      const t = (tipZ - bottomA.z) / (bottomB.z - bottomA.z);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThanOrEqual(1);
      const roofBottomYAtArmTip = bottomA.y + (bottomB.y - bottomA.y) * t;
      expect(roofBottomYAtArmTip).toBeGreaterThanOrEqual(armBottomY);
      expect(roofBottomYAtArmTip).toBeLessThanOrEqual(armTopY);
    }
  });

  it("CAM0（1600×900 と 375×812）から前面の瓦の筆線頂点が傾斜屋根板に隠れない", () => {
    const materials = makeStubMaterials();
    const gate = drainSteps(createScrollGate(makeStubToolkit(), materials));
    gate.group.updateMatrixWorld(true);

    const roofMeshes = gate.group.children.filter(
      (child): child is Mesh => child instanceof Mesh && child.material === materials.roof,
    );
    const strokeMesh = present(
      gate.group.children.find(
        (child): child is Mesh =>
          child instanceof Mesh &&
          child.geometry instanceof BufferGeometry &&
          child.geometry.getAttribute("aS") instanceof BufferAttribute,
      ),
    );
    const positions = strokeMesh.geometry.getAttribute("position");
    const directions = strokeMesh.geometry.getAttribute("aDir");
    const sizes = strokeMesh.geometry.getAttribute("aS");
    expect(positions).toBeInstanceOf(BufferAttribute);
    expect(directions).toBeInstanceOf(BufferAttribute);
    expect(sizes).toBeInstanceOf(BufferAttribute);
    if (
      !(positions instanceof BufferAttribute) ||
      !(directions instanceof BufferAttribute) ||
      !(sizes instanceof BufferAttribute)
    ) {
      return;
    }

    const camPos = new Vector3(CAM0.pos[0], CAM0.pos[1], CAM0.pos[2]);
    const raycaster = new Raycaster();
    const epsilon = new Vector3(1e-5, 1e-5, 1e-5);

    for (const [width, height] of [
      [DESIGN.w, DESIGN.h],
      [375, 812],
    ] as const) {
      const fov = introFov(width, height);
      const uPx = (2 * Math.tan((fov * Math.PI) / 360)) / height;
      let tileVertexCount = 0;
      let hiddenCount = 0;

      for (let i = 0; i < positions.count; i++) {
        const px = positions.getX(i);
        const py = positions.getY(i);
        const pz = positions.getZ(i);
        if (
          Math.abs(px) >= 2.25 ||
          py < 2.68 ||
          py > 3.42 ||
          pz < GATE_Z + 0.09 ||
          pz > GATE_Z + 1.15
        ) {
          continue;
        }
        tileVertexCount++;

        const point = new Vector3(px, py, pz);
        const dir = new Vector3(
          directions.getX(i),
          directions.getY(i),
          directions.getZ(i),
        ).normalize();
        const toCamera = camPos.clone().sub(point);
        const dist = toCamera.length();
        const viewDir = toCamera.divideScalar(dist);
        const sideVec = new Vector3().crossVectors(dir, viewDir).add(epsilon).normalize();
        const halfWidth = Math.max(sizes.getY(i), dist * uPx * 0.62);
        const worldPos = point
          .clone()
          .addScaledVector(sideVec, sizes.getX(i) * halfWidth)
          .addScaledVector(viewDir, Math.min(0.05 + dist * 0.004, dist * 0.4));

        const rayDir = worldPos.clone().sub(camPos);
        const rayDist = rayDir.length();
        raycaster.set(camPos, rayDir.divideScalar(rayDist));
        const hits = raycaster.intersectObjects(roofMeshes, false);
        const nearest = hits[0];
        if (nearest !== undefined && nearest.distance < rayDist - 1e-5) {
          hiddenCount++;
        }
      }

      expect(tileVertexCount).toBe(336);
      expect(hiddenCount).toBe(0);
    }
  });
});

describe("createScrollWalls と createScrollBridge", () => {
  it("塀は 5 区間すべてを本体・笠木・筆線の組で構築し、笠木の底面が WALL.h 以下である", () => {
    const materials = makeStubMaterials();
    const walls = drainSteps(createScrollWalls(makeStubToolkit(), materials));
    walls.updateMatrixWorld(true);
    expect(walls.children).toHaveLength(SCROLL_WALL_SEGMENTS.length);
    for (const child of walls.children) {
      expect(child.children).toHaveLength(3);
      const capMesh = child.children.find(
        (member): member is Mesh => member instanceof Mesh && member.material === materials.cap,
      );
      expect(capMesh).toBeInstanceOf(Mesh);
      if (!(capMesh instanceof Mesh)) continue;
      const capBounds = new Box3().setFromObject(capMesh);
      expect(capBounds.min.y).toBeLessThanOrEqual(WALL.h);
      expect(capBounds.max.y).toBeGreaterThan(WALL.roofY);
    }
  });

  it("橋は SCROLL_BRIDGE の位置と向きに床・欄干柱・橋脚・筆線を組み、橋脚が床板厚み内から地面以下へ接地する", () => {
    const materials = makeStubMaterials();
    const bridge = drainSteps(createScrollBridge(makeStubToolkit(), materials));
    bridge.updateMatrixWorld(true);
    expect(bridge.position.x).toBe(SCROLL_BRIDGE.x);
    expect(bridge.position.z).toBe(SCROLL_BRIDGE.z);
    expect(bridge.rotation.y).toBeCloseTo(-Math.atan2(SCROLL_BRIDGE.dz, SCROLL_BRIDGE.dx), 6);
    expect(bridge.children).toHaveLength(1 + 14 + 4 + 1);

    const piers = bridge.children.filter(
      (child): child is Mesh =>
        child instanceof Mesh &&
        child.material === materials.wood &&
        Math.abs(Math.abs(child.position.x) - 2.1) < 1e-6,
    );
    expect(piers).toHaveLength(4);

    const deckTopY = bridgeDeckHeight(2.1);
    const deckBottomY = deckTopY - 0.2;
    for (const pier of piers) {
      const pierBounds = new Box3().setFromObject(pier);
      expect(pierBounds.min.y).toBeLessThanOrEqual(0);
      expect(pierBounds.max.y).toBeGreaterThanOrEqual(deckBottomY);
      expect(pierBounds.max.y).toBeLessThanOrEqual(deckTopY);
    }
  });
});
