import { MeshBasicMaterial, Mesh, Shape, ShapeGeometry, type Scene, type Vector3 } from "three";
import { OTHER_TREES, POND, STATIONS, STEP_R, STEPS } from "../../domain/layout";
import { mixHex, type ScenePalette } from "./scene-colors.logic";
import { rock, tree, type TreeLeaf } from "./scene-parts.adapter";

/** 石。[x, z, 大きさ x, y, z] */
const ROCKS: readonly (readonly [number, number, number, number, number])[] = [
  [-2.6, 3.65, 0.55, 0.62, 0.42],
  [-3.25, 3.7, 0.24, 0.22, 0.2],
  [-7.0, -6.9, 0.85, 0.95, 0.65],
  [-6.1, -7.5, 0.42, 0.4, 0.4],
  [-7.7, -6.1, 0.5, 0.32, 0.42],
  [5.6, -1.3, 0.55, 0.4, 0.45],
  [2.0, -10.2, 0.4, 0.3, 0.36],
];

export function addStones(scene: Scene, C: ScenePalette, R: () => number): void {
  STEPS.concat([
    [-0.1, -1.7],
    [0.1, -3.0],
  ]).forEach(([x, z], i) => {
    const m = rock(R, C.stone, STEP_R, 0.07, STEP_R * 0.82);
    m.position.set(x, 0.02, z);
    m.rotation.y = i;
    scene.add(m);
  });
  for (const [x, z, sx, sy, sz] of ROCKS) {
    const m = rock(R, C.stone, sx, sy, sz);
    m.position.set(x, sy * 0.25, z);
    m.rotation.y = R() * 6;
    scene.add(m);
  }
}

/** 池と、池の縁の石 */
export function addPond(scene: Scene, C: ScenePalette, R: () => number): void {
  const sh = new Shape();
  sh.absellipse(0, 0, POND.rx, POND.rz, 0, Math.PI * 2, false, 0);
  const water = new Mesh(new ShapeGeometry(sh, 48), new MeshBasicMaterial({ color: C.water }));
  water.rotation.x = -Math.PI / 2;
  water.rotation.z = POND.rot;
  water.position.set(POND.x, 0.02, POND.z);
  scene.add(water);
  for (let i = 0; i < POND_RIM_STONES; i++) {
    const [x, z] = pondRimPoint(i);
    const m = rock(R, C.stone, 0.3 + R() * 0.22, 0.16 + R() * 0.12, 0.26 + R() * 0.1);
    m.position.set(x, 0.05, z);
    m.rotation.y = R() * 6;
    scene.add(m);
  }
}

/** 池の縁に並べる石の数 */
export const POND_RIM_STONES = 15;

/** 池の縁の `i` 番目の石を置く地面の位置 [x, z]。池の楕円の少し外に、回した楕円に沿って等間隔に並べる */
export function pondRimPoint(i: number): readonly [number, number] {
  const a = (i / POND_RIM_STONES) * Math.PI * 2 + 0.2;
  const ex = Math.cos(a) * (POND.rx + 0.12);
  const ez = Math.sin(a) * (POND.rz + 0.12);
  const cos = Math.cos(POND.rot);
  const sin = Math.sin(POND.rot);
  return [POND.x + ex * cos + ez * sin, POND.z - ex * sin + ez * cos];
}

/**
 * 松と、和紙を掛ける 3 本の木を植える。
 * @returns 和紙を掛ける 3 本の木の、枝を伸ばし始める点。STATIONS の順に並ぶ
 */
export function plantTrees(scene: Scene, C: ScenePalette, R: () => number): Vector3[] {
  const pineLeaf: TreeLeaf = {
    shape: "fan",
    colors: [C.pine, C.pineLight, mixHex(C.pine, C.pineLight, 0.5)],
  };
  for (const t of OTHER_TREES) plantTree(scene, R, C.bark, t, pineLeaf);
  return STATIONS.map(({ tree: t }) =>
    plantTree(scene, R, C.bark, t, t.leaf === "pine" ? pineLeaf : C.leaf),
  );
}

/** 木を 1 本植え、枝を伸ばし始める点を返す */
function plantTree(
  scene: Scene,
  R: () => number,
  bark: string,
  t: { readonly at: readonly [number, number]; readonly s: number; readonly dir: 1 | -1 },
  leaf: TreeLeaf | null,
): Vector3 {
  const { group, boughFrom } = tree(R, bark, t.s, t.dir, leaf);
  group.position.set(t.at[0], 0, t.at[1]);
  scene.add(group);
  return group.position.clone().add(boughFrom);
}
