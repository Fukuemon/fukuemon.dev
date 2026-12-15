// 庭の構造物を組み立てる。門、塀、灯籠。箱の位置と大きさは gateAndWallBoxes が決め、メッシュはここで作る。
import { BoxGeometry, Mesh, MeshLambertMaterial, type Scene } from "three";
import { GATE, GATE_Z, WALL } from "../../domain/layout";
import type { ScenePalette } from "./scene-colors";
import { lantern } from "./scene-parts";

/** [中心 x, y, z, 幅, 高さ, 奥行き]（m） */
export type BoxSpec = readonly [number, number, number, number, number, number];

/** 構造物の箱 1 つ。tilt は x 軸まわりの傾き（rad） */
export interface StructureBox {
  readonly box: BoxSpec;
  readonly material: "wood" | "roof" | "plaster";
  readonly tilt?: number;
}

/** 門の柱、貫、腕木、扉、屋根と、門の左右、奥、両脇の塀の箱を、置く順に返す */
export function gateAndWallBoxes(): StructureBox[] {
  const out: StructureBox[] = [];
  const add = (box: BoxSpec, material: StructureBox["material"], tilt?: number) =>
    out.push(tilt === undefined ? { box, material } : { box, material, tilt });
  for (const b of [...GATE.posts, ...GATE.beams, ...GATE.arms]) add(b, "wood");
  const door = GATE.door;
  for (const s of [1, -1]) {
    add([s * door.x, door.h / 2, GATE_Z - 0.08 - door.len / 2, 0.06, door.h, door.len], "wood");
  }
  add(GATE.ridge, "roof");
  const rf = GATE.roof;
  const slope = Math.hypot(rf.depth, rf.ridgeY - rf.eaveY);
  const tilt = Math.atan2(rf.ridgeY - rf.eaveY, rf.depth);
  for (const s of [1, -1]) {
    add(
      [0, (rf.ridgeY + rf.eaveY) / 2, GATE_Z + (s * rf.depth) / 2, rf.halfW * 2, 0.12, slope],
      "roof",
      s * tilt,
    );
  }
  const wall = (x: number, z: number, w: number, d: number, roofW: number, roofD: number) => {
    add([x, WALL.h / 2, z, w, WALL.h, d], "plaster");
    add([x, WALL.roofY, z, roofW, 0.14, roofD], "roof");
  };
  const len = WALL.x1 - WALL.x0;
  for (const s of [1, -1]) {
    wall((s * (WALL.x0 + WALL.x1)) / 2, GATE_Z, len, WALL.t, len + 0.1, 0.75);
  }
  wall(0, -13.2, 32, WALL.t, 32, 0.75);
  for (const s of [1, -1]) wall(s * 14.5, -5.1, WALL.t, 16.2, 0.75, 16.2);
  return out;
}

/** 門と塀を、影を落として受ける箱で場面に置く */
export function addGateAndWalls(scene: Scene, C: ScenePalette): void {
  const materials = {
    wood: new MeshLambertMaterial({ color: C.wood }),
    roof: new MeshLambertMaterial({ color: C.roof }),
    plaster: new MeshLambertMaterial({ color: C.plaster }),
  };
  for (const {
    box: [x, y, z, w, h, d],
    material,
    tilt,
  } of gateAndWallBoxes()) {
    const b = new Mesh(new BoxGeometry(w, h, d), materials[material]);
    b.position.set(x, y, z);
    if (tilt !== undefined) b.rotation.x = tilt;
    b.castShadow = true;
    b.receiveShadow = true;
    scene.add(b);
  }
}

/** 奥の塀の手前に、灯籠を置く */
export function addLantern(scene: Scene, C: ScenePalette): void {
  const lamp = lantern(C.stone, C.lamp, C.lampOn);
  lamp.position.set(-1.5, 0, -11.3);
  lamp.rotation.y = 0.3;
  scene.add(lamp);
}
