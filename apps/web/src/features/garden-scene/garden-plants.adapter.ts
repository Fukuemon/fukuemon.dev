import {
  type CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type ShaderMaterial,
  SphereGeometry,
  Vector3,
} from "three";
import type { Season, TimeOfDay } from "../../domain/season";
import { present } from "../../shared/lib/present.logic";
import { rng } from "../../shared/lib/rng";
import type { Steps } from "./ink/steps.logic";
import { createTubeGeometry } from "./ink/ink-geometry.adapter";
import { TAU, type Point3 } from "./ink/ink-geometry.logic";
import { INK_ATLAS_TILES, type InkAtlasTile, type LeafInstance } from "./ink/ink-leaves.adapter";
import { createInkColor, type InkToolkit } from "./ink/ink-materials.adapter";
import { createStrokeBuilder, type StrokeBuilder } from "./ink/ink-strokes.logic";
import {
  INK_PLANT_COLORS,
  INK_SEASON_PALETTES,
  INK_TIME_PALETTES,
  mixSrgbHex,
} from "./ink/scene-colors.logic";
import {
  IRIS_SPOTS,
  SCROLL_LANTERNS,
  SCROLL_MOSS,
  SCROLL_POND,
  SCROLL_TREES,
  SUSUKI_SPOTS,
  TREE_PADS,
  TREE_TRUNK,
  isInSand,
} from "./garden-layout.logic";

/** 植栽と景物の組み立てに使う、ツールキットの一部 */
type PlantToolkit = Pick<
  InkToolkit,
  "createSolidMaterial" | "createInkedMesh" | "createStrokeMesh" | "createLeafMesh"
>;

/** 植栽を 1 回組み立てる間に使う、季節と時間帯の値と、場面に共通する葉の入れ物 */
type Planting = Readonly<{
  toolkit: PlantToolkit;
  season: Season;
  winter: boolean;
  ink: string;
  paper: string;
  white: string;
  /** 夜は色を霞に寄せる */
  dim: (color: string, ratio?: number) => string;
  bark: ShaderMaterial;
  /** 草の房 */
  tufts: LeafInstance[];
  /** 地面や水面に寝かせる葉 */
  flat: LeafInstance[];
}>;

type TreeSpec = (typeof SCROLL_TREES)[number];

const hashRng = (seed: number): (() => number) => rng(Math.round(seed * 1000) + 77);

function addPineClump(
  p: Planting,
  rand: () => number,
  tip: Vector3,
  size: number,
  wash: LeafInstance[],
  needles: (readonly [number, LeafInstance])[],
): void {
  const { pine } = INK_SEASON_PALETTES[p.season];
  for (let k = 0; k < 5; k++) {
    const an = rand() * TAU;
    const d = Math.sqrt(rand()) * size * 0.5;
    wash.push({
      position: [
        tip.x + Math.cos(an) * d,
        tip.y + (rand() * 0.22 - 0.02) * size,
        tip.z + Math.sin(an) * d,
      ],
      size: size * (0.75 + rand() * 0.4),
      tile: INK_ATLAS_TILES.wash,
      rotation: rand() * 6,
      color: p.dim(mixSrgbHex(pine, p.ink, 0.25), 0.25),
      alpha: 0.5,
      sway: 0.3,
    });
  }
  for (let k = 0; k < 30; k++) {
    const an = rand() * TAU;
    const d = Math.sqrt(rand());
    const h = (1 - d * d) * 0.26 + rand() * 0.07 - 0.04;
    needles.push([
      h,
      {
        position: [
          tip.x + Math.cos(an) * d * size * 0.72,
          tip.y + h * size,
          tip.z + Math.sin(an) * d * size * 0.6,
        ],
        size: size * (0.4 + rand() * 0.17),
        rotation: (rand() - 0.5) * 0.7 - Math.cos(an) * d * 0.25,
        tile: present([INK_ATLAS_TILES.fan0, INK_ATLAS_TILES.fan1, INK_ATLAS_TILES.fan2][k % 3]),
        color: mixSrgbHex(p.dim(pine, 0.15), p.ink, 0.3 + (0.3 - h) * 1.5 + rand() * 0.15),
        alpha: 0.92,
        sway: 0.5,
      },
    ]);
  }
  if (!p.winter) return;
  for (let k = 0; k < 34; k++) {
    const an = rand() * TAU;
    const d = Math.sqrt(rand());
    const h = (1 - d * d) * 0.2 + 0.16;
    const round = k % 3 !== 0;
    needles.push([
      0.1 + h,
      {
        position: [
          tip.x + Math.cos(an) * d * size * 0.66,
          tip.y + h * size,
          tip.z + Math.sin(an) * d * size * 0.55,
        ],
        size: size * (round ? 0.2 + rand() * 0.12 : 0.3),
        tile: round ? INK_ATLAS_TILES.wash : k % 9 ? INK_ATLAS_TILES.fan0 : INK_ATLAS_TILES.fan1,
        rotation: round ? rand() * 6 : (rand() - 0.5) * 0.6,
        color: mixSrgbHex(p.white, p.ink, rand() * 0.1),
        alpha: 1.5,
        sway: 0.3,
      },
    ]);
  }
}

function addLeafClump(
  p: Planting,
  rand: () => number,
  tip: Vector3,
  size: number,
  tiles: readonly [InkAtlasTile, InkAtlasTile],
  wash: LeafInstance[],
  leaves: (readonly [number, LeafInstance])[],
): void {
  const { leaf } = INK_SEASON_PALETTES[p.season];
  const pick = (): string => present(leaf[Math.floor(rand() * 3)]);
  for (let k = 0; k < 4; k++) {
    const an = rand() * TAU;
    const d = Math.sqrt(rand()) * size * 0.5;
    wash.push({
      position: [
        tip.x + Math.cos(an) * d,
        tip.y + (rand() - 0.3) * 0.5 * size,
        tip.z + Math.sin(an) * d,
      ],
      size: size * (0.9 + rand() * 0.5),
      tile: INK_ATLAS_TILES.wash,
      rotation: rand() * 6,
      color: p.dim(mixSrgbHex(pick(), p.paper, 0.2)),
      alpha: 0.42,
      sway: 0.3,
    });
  }
  for (let k = 0; k < 25; k++) {
    const an = rand() * TAU;
    const d = Math.cbrt(rand());
    const y = (rand() * 2 - 1) * Math.sqrt(1 - d * d * 0.8) * 0.46;
    leaves.push([
      y,
      {
        position: [
          tip.x + Math.cos(an) * d * size * 0.78,
          tip.y + (y + 0.12) * size,
          tip.z + Math.sin(an) * d * size * 0.7,
        ],
        size: size * (0.36 + rand() * 0.2),
        rotation: (rand() - 0.5) * 1.5,
        tile: k % 2 ? tiles[1] : tiles[0],
        color:
          k % 9 === 0
            ? mixSrgbHex(present(leaf[0]), p.ink, 0.42)
            : mixSrgbHex(p.dim(pick()), p.ink, 0.04 + Math.max(0, -y) * 0.5),
        alpha: 0.95,
        sway: 1,
      },
    ]);
  }
}

function addBareTwigs(
  p: Planting,
  rand: () => number,
  [a, mid, tip]: readonly [Vector3, Vector3, Vector3],
  size: number,
  treeScale: number,
  strokes: StrokeBuilder,
): void {
  for (let k = 0; k < 7; k++) {
    const an = rand() * TAU;
    const l = (0.4 + rand() * 0.5) * size;
    strokes.add(
      [
        [tip.x, tip.y, tip.z],
        [tip.x + Math.cos(an) * l * 0.5, tip.y + 0.16 * size, tip.z + Math.sin(an) * l * 0.5],
        [tip.x + Math.cos(an) * l, tip.y + (0.15 + rand() * 0.45) * size, tip.z + Math.sin(an) * l],
      ],
      { width: 0.03 * treeScale, alpha: 0.85, dry: 0.45, taperOut: 0.7, segments: 6 },
    );
  }
  strokes.add(
    [
      [a.x, a.y + 0.06 * treeScale, a.z],
      [mid.x, mid.y + 0.06 * treeScale, mid.z],
      [tip.x, tip.y + 0.04 * treeScale, tip.z],
    ],
    { width: 0.07 * treeScale, alpha: 0.95, dry: 0.4, color: p.white },
  );
}

function addSnowRopes(
  strokes: StrokeBuilder,
  curve: CatmullRomCurve3,
  pads: readonly (readonly [number, number, number, number])[],
  scale: number,
  dir: number,
): void {
  const top: Point3 = [curve.getPoint(1).x * 0.45, 3.9 * scale, 0];
  strokes.add([[top[0], 0, 0.1], [top[0], 2 * scale, 0.1], top], {
    width: 0.06,
    alpha: 0.9,
    dry: 0.4,
    taperOut: 0.1,
  });
  for (const [u, dx, oz, size] of pads) {
    const a = curve.getPoint(u);
    for (const q of [-0.8, -0.3, 0.3, 0.8]) {
      strokes.add(
        [top, [a.x + (dx * dir + q * size) * scale, a.y + 0.3 * scale, a.z + oz * scale]],
        { width: 0.018, alpha: 0.8, dry: 0.3, taperIn: 0.02, taperOut: 0.05, segments: 8 },
      );
    }
  }
}

function addFallenLeaves(
  p: Planting,
  rand: () => number,
  [x, z, s, dir]: TreeSpec,
  ground: "petal" | "leaf",
): void {
  const { leaf } = INK_SEASON_PALETTES[p.season];
  for (let k = 0; k < 70; k++) {
    const a = rand() * TAU;
    const d = Math.sqrt(rand()) * 2.7 * s;
    p.flat.push({
      position: [x + 0.8 * s * dir + Math.cos(a) * d, 0.03 + rand() * 0.01, z + Math.sin(a) * d],
      size: (p.season === "spring" ? 0.075 : 0.12) * (0.7 + rand() * 0.6),
      rotation: rand() * 6,
      tile: INK_ATLAS_TILES[ground],
      color: p.dim(present(leaf[Math.floor(rand() * 2)]), 0.3),
      facing: 2,
    });
  }
}

function* createTree(p: Planting, spec: TreeSpec): Steps<Group> {
  const [x, z, s, dir, isPine, extra] = spec;
  const palette = INK_SEASON_PALETTES[p.season];
  const seed = x * 3 + z;
  const rand = hashRng(Math.abs(seed) + 1);
  const group = new Group();
  const strokes = createStrokeBuilder(Math.abs(seed) * 10 + 3);
  const trunk = createTubeGeometry(
    TREE_TRUNK.map(([px, py, pz]) => [px * dir * s, py * s, pz * s] as const),
    0.15 * s,
    0.06 * s,
    { segments: 24, radialSegments: 9, seed },
  );
  group.add(
    p.toolkit.createInkedMesh(trunk.geometry, p.bark, {
      width: 0.022 * s + 0.004,
      alpha: 0.95,
      dry: 0.5,
    }),
  );

  const wash: LeafInstance[] = [];
  const front: (readonly [number, LeafInstance])[] = [];
  const pads = [...TREE_PADS];
  for (let k = 0; k < extra; k++) {
    pads.push([
      0.45 + rand() * 0.55,
      (rand() - 0.5) * 2.6,
      (rand() - 0.5) * 2.2,
      0.6 + rand() * 0.45,
    ]);
  }
  for (const [u, dx, oz, padSize] of pads) {
    const a = trunk.curve.getPoint(u);
    const tip = new Vector3(a.x + dx * dir * s, a.y + 0.15 * s, a.z + oz * s);
    const mid = new Vector3((a.x + tip.x) / 2, a.y + 0.25 * s, (a.z + tip.z) / 2);
    const nodes = [a, mid, tip].map((v) => [v.x, v.y, v.z] as const);
    const branch = createTubeGeometry(nodes, 0.05 * s, 0.018 * s, {
      segments: 9,
      radialSegments: 6,
      seed: u * 9,
    });
    group.add(new Mesh(branch.geometry, p.bark));
    strokes.add(nodes, { width: 0.1 * s, alpha: 0.9, dry: 0.55, taperIn: 0.04, taperOut: 0.4 });
    for (let k = 0; k < 4; k++) {
      const q = branch.curve.getPoint(0.3 + 0.2 * k);
      const an = rand() * TAU;
      const l = (0.28 + rand() * 0.35) * s * padSize;
      strokes.add(
        [
          [q.x, q.y, q.z],
          [q.x + Math.cos(an) * l * 0.5, q.y + 0.12 * s, q.z + Math.sin(an) * l * 0.5],
          [q.x + Math.cos(an) * l, q.y + (0.16 + rand() * 0.2) * s, q.z + Math.sin(an) * l],
        ],
        { width: 0.034 * s, alpha: 0.85, dry: 0.5, taperOut: 0.6, segments: 6 },
      );
    }
    const size = padSize * s;
    if (isPine) addPineClump(p, rand, tip, size, wash, front);
    else if (palette.tiles) {
      const [first, second] = palette.tiles;
      const tiles = [INK_ATLAS_TILES[first], INK_ATLAS_TILES[second]] as const;
      addLeafClump(p, rand, tip, size, tiles, wash, front);
    } else addBareTwigs(p, rand, [a, mid, tip], size, s, strokes);
    yield;
  }
  if (isPine && p.winter && s > 1.2) addSnowRopes(strokes, trunk.curve, pads, s, dir);

  group.add(p.toolkit.createStrokeMesh(strokes.build()));
  yield;
  if (wash.length) group.add(p.toolkit.createLeafMesh(wash));
  if (front.length) {
    const sorted = front.toSorted((a, b) => a[0] - b[0]).map(([, item]) => item);
    group.add(p.toolkit.createLeafMesh(sorted));
  }
  present(group.children.at(-1)).position.y = 0.001;
  group.position.set(x, 0, z);

  for (let k = 0; k < 9; k++) {
    const a = rand() * TAU;
    const d = (0.25 + rand()) * s;
    p.tufts.push({
      position: [x + Math.cos(a) * d, 0.13, z + Math.sin(a) * d],
      size: 0.3 + rand() * 0.16,
      tile: INK_ATLAS_TILES.grass,
      rotation: (rand() - 0.5) * 0.2,
      color: mixSrgbHex(p.dim(palette.moss), p.ink, 0.55),
      alpha: p.winter ? 0.4 : 0.8,
      facing: 1,
    });
  }
  if (!isPine && palette.ground) addFallenLeaves(p, rand, spec, palette.ground);
  return group;
}

function createLantern(
  toolkit: PlantToolkit,
  material: ShaderMaterial,
  time: TimeOfDay,
  [x, z, scale, ry]: (typeof SCROLL_LANTERNS)[number],
): Group {
  const { ink, paper } = INK_TIME_PALETTES[time];
  const group = new Group();
  for (const [geometry, y] of [
    [new CylinderGeometry(0.3, 0.36, 0.16, 6, 2), 0.08],
    [new CylinderGeometry(0.11, 0.14, 0.78, 12, 4), 0.54],
    [new CylinderGeometry(0.3, 0.18, 0.14, 6, 2), 1],
    [new CylinderGeometry(0.2, 0.2, 0.3, 6, 2), 1.22],
    [new ConeGeometry(0.46, 0.28, 6, 3), 1.5],
    [new SphereGeometry(0.08, 12, 8), 1.7],
  ] as const) {
    const part = toolkit.createInkedMesh(geometry, material, {
      width: 0.012,
      alpha: 0.95,
      dry: 0.45,
    });
    part.position.y = y;
    group.add(part);
  }
  const night = time === "night";
  const lit = night || time === "evening";
  const pane = new MeshBasicMaterial({
    color: createInkColor(lit ? INK_PLANT_COLORS.lampLit : mixSrgbHex(ink, paper, 0.1)),
  });
  const paneGeometry = new PlaneGeometry(0.15, 0.17);
  for (let k = 0; k < 3; k++) {
    const a = (k * TAU) / 3 + 0.52;
    const mesh = new Mesh(paneGeometry, pane);
    mesh.position.set(Math.sin(a) * 0.182, 1.22, Math.cos(a) * 0.182);
    mesh.rotation.y = a;
    group.add(mesh);
  }
  if (lit) {
    group.add(
      toolkit.createLeafMesh(
        [
          {
            position: [0, 1.22, 0],
            size: night ? 2.6 : 1.3,
            tile: INK_ATLAS_TILES.dot,
            color: INK_PLANT_COLORS.lampGlow,
            alpha: night ? 0.3 : 0.2,
            sway: 0,
          },
        ],
        { glow: true, renderOrder: 4 },
      ),
    );
  }
  group.scale.setScalar(scale);
  group.position.set(x, 0, z);
  group.rotation.y = ry;
  return group;
}

/** 苔の草、秋のすすき、夏の菖蒲と蓮、散り敷く葉を足し、蓮の葉の縁の線を返す */
function addSeasonalGrowth(p: Planting): Mesh | null {
  const { leaf, moss, ground } = INK_SEASON_PALETTES[p.season];
  const rand = rng(91);
  for (const spot of SCROLL_MOSS) {
    for (let k = 0; k < spot.radius * 9; k++) {
      const a = rand() * TAU;
      const d = Math.sqrt(rand()) * 0.86;
      p.tufts.push({
        position: [
          spot.x + Math.cos(a) * spot.radius * d,
          0.08,
          spot.z + Math.sin(a) * spot.radius * (spot.aspect ?? 0.7) * d,
        ],
        size: 0.17 + rand() * 0.16,
        tile: INK_ATLAS_TILES.grass,
        color: mixSrgbHex(p.dim(moss), p.ink, 0.35 + rand() * 0.3),
        alpha: p.winter ? 0.25 : 0.7,
        facing: 1,
      });
    }
  }
  if (p.season === "autumn") {
    for (const [x, z] of SUSUKI_SPOTS) {
      for (let k = 0; k < 5; k++) {
        p.tufts.push({
          position: [x + (rand() - 0.5) * 1.1, 0.78, z + (rand() - 0.5) * 0.7],
          size: 1.3 + rand() * 0.45,
          tile: INK_ATLAS_TILES.susuki,
          color: mixSrgbHex(p.dim(INK_PLANT_COLORS.susuki), p.ink, 0.35 + rand() * 0.2),
          alpha: 0.95,
          facing: 1,
          rotation: (rand() - 0.5) * 0.12,
        });
      }
    }
  }
  let lotusRims: Mesh | null = null;
  if (p.season === "summer") {
    for (const [x, z] of IRIS_SPOTS) {
      for (let k = 0; k < 4; k++) {
        const px = x + (rand() - 0.5) * 0.9;
        const pz = z + (rand() - 0.5) * 0.6;
        p.tufts.push({
          position: [px, 0.55, pz],
          size: 1.25,
          tile: INK_ATLAS_TILES.grass,
          color: mixSrgbHex(p.dim(INK_PLANT_COLORS.reed), p.ink, 0.25),
          facing: 1,
        });
        p.tufts.push({
          position: [px, 0.64, pz + 0.02],
          size: 0.46,
          tile: INK_ATLAS_TILES.iris,
          color: p.dim(INK_PLANT_COLORS.iris, 0.2),
          facing: 1,
        });
      }
    }
    const rims = createStrokeBuilder(95);
    for (let k = 0; k < 22; k++) {
      const a = rand() * TAU;
      const q = 0.35 + rand() * 0.45;
      const x = SCROLL_POND.x + Math.cos(a) * SCROLL_POND.rx * q;
      const z = SCROLL_POND.z + Math.sin(a) * SCROLL_POND.rz * q;
      const r = 0.17 + rand() * 0.15;
      p.flat.push({
        position: [x, 0.05, z],
        size: r * 2.3,
        tile: INK_ATLAS_TILES.dot,
        color: mixSrgbHex(p.dim(INK_PLANT_COLORS.lotusLeaf), p.ink, 0.2),
        alpha: 0.95,
        facing: 2,
      });
      rims.ring(x, 0.055, z, r, r, { width: 0.02, alpha: 0.7, dry: 0.5 });
      if (k % 4 === 0) {
        p.tufts.push({
          position: [x, 0.2, z],
          size: 0.34,
          tile: INK_ATLAS_TILES.sakura0,
          color: p.dim(INK_PLANT_COLORS.lotusFlower, 0.2),
        });
      }
    }
    lotusRims = p.toolkit.createStrokeMesh(rims.build());
  }
  if (ground) {
    for (let k = 0; k < 90; k++) {
      const x = -13 + rand() * 26;
      const z = -36 + rand() * 38;
      if (isInSand(x, z, 1.05)) continue;
      p.flat.push({
        position: [x, 0.03, z],
        size: (p.season === "spring" ? 0.07 : 0.12) * (0.7 + rand() * 0.6),
        rotation: rand() * 6,
        tile: INK_ATLAS_TILES[ground],
        color: p.dim(present(leaf[0]), 0.3),
        alpha: 0.9,
        facing: 2,
      });
    }
  }
  return lotusRims;
}

/** 升目の中心を原点にして、1 升ぶんの草のメッシュを作る */
function createTuftMesh(toolkit: PlantToolkit, key: string, items: readonly LeafInstance[]): Mesh {
  const [a = 0, b = 0] = key.split(",").map((v) => Number(v) * 3);
  const mesh = toolkit.createLeafMesh(
    items.map((item) => ({
      ...item,
      position: [item.position[0] - a, item.position[1], item.position[2] - b] as const,
    })),
  );
  mesh.position.set(a, 0, b);
  return mesh;
}

/** 草は奥行きで描く順を決めるので、3m の升目ごとのメッシュに分ける */
function* createTuftMeshes(toolkit: PlantToolkit, tufts: readonly LeafInstance[]): Steps<Mesh[]> {
  const cells = Map.groupBy(
    tufts,
    ({ position }) => `${Math.round(position[0] / 3)},${Math.round(position[2] / 3)}`,
  );
  const meshes: Mesh[] = [];
  for (const [key, items] of cells) {
    meshes.push(createTuftMesh(toolkit, key, items));
    yield;
  }
  return meshes;
}

/**
 * 松、季節の木、石灯籠、草と苔の房、季節の景物をまとめて構築する。地面の苔のにじみは含まない。
 * @param toolkit 墨の材質ツールキット
 * @param season 季節（葉と景物を決める）
 * @param time 時間帯（夜の色と灯籠の明かりを決める）
 * @returns 植栽と景物のグループ
 * @example
 * ```ts
 * scene.add(yield* createScrollPlants(toolkit, "spring", "day"));
 * ```
 */
export function* createScrollPlants(
  toolkit: PlantToolkit,
  season: Season,
  time: TimeOfDay,
): Steps<Group> {
  const { ink, paper, mist, white } = INK_TIME_PALETTES[time];
  const night = time === "night";
  const planting: Planting = {
    toolkit,
    season,
    winter: season === "winter",
    ink,
    paper,
    white,
    dim: (color, ratio = 0.42) => (night ? mixSrgbHex(color, mist, ratio) : color),
    bark: toolkit.createSolidMaterial({ tone: 0.9, grain: 0.7, snow: 0.7, useUv: true }),
    tufts: [],
    flat: [],
  };
  const group = new Group();
  const lampMaterial = toolkit.createSolidMaterial({ tone: 0.5, cun: 0.2, foot: 0.3 });
  for (const spec of SCROLL_LANTERNS) {
    group.add(createLantern(toolkit, lampMaterial, time, spec));
    yield;
  }
  for (const spec of SCROLL_TREES) group.add(yield* createTree(planting, spec));
  const lotusRims = addSeasonalGrowth(planting);
  if (lotusRims) group.add(lotusRims);
  yield;
  if (planting.flat.length) {
    group.add(toolkit.createLeafMesh(planting.flat, { renderOrder: 1.5 }));
    yield;
  }
  group.add(...(yield* createTuftMeshes(toolkit, planting.tufts)));
  return group;
}

function fallingItems(season: Season, time: TimeOfDay): LeafInstance[] {
  const { fall } = INK_SEASON_PALETTES[season];
  const { ink, mist, white } = INK_TIME_PALETTES[time];
  const night = time === "night";
  const rand = rng(97);
  const position = (): Point3 => [rand() * 22, rand() * 7, rand() * 22];
  const items: LeafInstance[] = [];
  if (fall) {
    const winter = season === "winter";
    const dayColor = night ? mixSrgbHex(fall.color, mist, 0.25) : fall.color;
    const snowColor = night ? INK_PLANT_COLORS.snowNight : mixSrgbHex(white, ink, 0.22);
    for (let k = 0; k < fall.count; k++) {
      items.push({
        position: position(),
        size: fall.size * (0.7 + rand() * 0.7),
        tile: INK_ATLAS_TILES[fall.tile],
        color: winter ? snowColor : dayColor,
        alpha: winter ? 0.85 : 0.95,
        sway: fall.speed * (0.7 + rand() * 0.6),
        facing: rand(),
        drift: winter ? 0.2 : 1,
      });
    }
  }
  return items;
}

function fireflyItems(time: "evening" | "night"): LeafInstance[] {
  const rand = rng(97);
  return Array.from({ length: 46 }, () => ({
    position: [rand() * 22, rand() * 7, rand() * 22] as const,
    size: 0.13 + rand() * 0.12,
    tile: INK_ATLAS_TILES.dot,
    color: time === "night" ? INK_PLANT_COLORS.fireflyNight : INK_PLANT_COLORS.fireflyEvening,
    alpha: 0.85,
    sway: 0.05,
    facing: rand(),
    drift: 0.6,
  }));
}

/**
 * 舞う物を構築する。春は花びら、秋は紅葉、冬は雪で、夏は夕と夜だけ蛍を出す。
 * 位置は時刻の uniform だけで決まるので、時刻を進めなければその場で止まる。
 * @param toolkit 墨の材質ツールキット
 * @param season 季節
 * @param time 時間帯
 * @returns 舞う物のメッシュ。舞う物が無い季節と時間帯は null
 * @example
 * ```ts
 * const falling = createScrollFalling(toolkit, "summer", "night");
 * ```
 */
export function createScrollFalling(
  toolkit: Pick<InkToolkit, "createLeafMesh">,
  season: Season,
  time: TimeOfDay,
): Mesh | null {
  const firefly = season === "summer" && (time === "evening" || time === "night");
  const items = firefly ? fireflyItems(time) : fallingItems(season, time);
  if (items.length === 0) return null;
  return toolkit.createLeafMesh(items, { fall: true, glow: firefly, renderOrder: 5 });
}
