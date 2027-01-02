import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  type ShaderMaterial,
  Shape,
  Vector2,
} from "three";
import { GATE, GATE_Z, WALL } from "../../domain/layout";
import { present } from "../../shared/lib/present.logic";
import type { Steps } from "./ink/steps.logic";
import { type Point3 } from "./ink/ink-geometry.logic";
import { type InkToolkit } from "./ink/ink-materials.adapter";
import { createStrokeBuilder } from "./ink/ink-strokes.logic";
import {
  SCROLL_BRIDGE,
  SCROLL_WALL_SEGMENTS,
  type WallSegment,
  bridgeDeckHeight,
  generateBridgeDeckPositions,
  wallSegmentTransform,
} from "./garden-layout.logic";

/** 門・塀・橋の構築に使う墨の面マテリアル一式 */
export type ScrollStructureMaterials = Readonly<{
  wood: ShaderMaterial;
  woodAcross: ShaderMaterial;
  roof: ShaderMaterial;
  plaster: ShaderMaterial;
  door: ShaderMaterial;
  cap: ShaderMaterial;
  bridge: ShaderMaterial;
}>;

/** 門の構築結果。本体グループと投影検証用の柱グループを返す */
export type ScrollGateResult = Readonly<{
  group: Group;
  posts: readonly Group[];
}>;

type GateToolkit = Pick<InkToolkit, "createInkedMesh" | "createStrokeMesh">;

/**
 * 門・塀・橋が共有する墨の面マテリアルを作成する。
 * @param toolkit 墨の材質ツールキット
 * @returns 構造物用マテリアル一式
 * @example
 * ```ts
 * const materials = createStructureMaterials(toolkit);
 * ```
 */
export function createStructureMaterials(
  toolkit: Pick<InkToolkit, "createSolidMaterial">,
): ScrollStructureMaterials {
  // constraint: 屋根と梁と腕木は大きく濃い面で、にじみの形で染めると約 0.4 秒で塊になって現れるので、evenTint にする(2027-01-02 に時刻を止めた画像で確認)
  return {
    wood: toolkit.createSolidMaterial({ tone: 1.02, grain: 0.4, snow: 0 }),
    woodAcross: toolkit.createSolidMaterial({
      tone: 1.02,
      grain: 0.35,
      across: true,
      snow: 0.6,
      evenTint: true,
    }),
    roof: toolkit.createSolidMaterial({ tone: 0.95, grain: 0.14, across: true, evenTint: true }),
    plaster: toolkit.createSolidMaterial({ tone: 0.05, foot: 0.8, snow: 0.2, band: 1 }),
    door: toolkit.createSolidMaterial({ tone: 0.8, grain: 0.3, snow: 0 }),
    cap: toolkit.createSolidMaterial({ tone: 0.98, grain: 0.3, across: true }),
    bridge: toolkit.createSolidMaterial({ tone: 0.62, grain: 0.5, snow: 0.9, side: DoubleSide }),
  };
}

function addBox(
  parent: Group,
  [x, y, z, w, h, d]: readonly [number, number, number, number, number, number],
  material: ShaderMaterial,
  rotationX = 0,
): Mesh {
  const mesh = new Mesh(new BoxGeometry(w, h, d, 1, 1, 1), material);
  mesh.position.set(x, y, z);
  mesh.rotation.x = rotationX;
  parent.add(mesh);
  return mesh;
}

/**
 * `domain/layout.ts` の `GATE`・`GATE_Z` と同じ座標・寸法で、柱・梁・腕木・棟・屋根・開いた扉・筆線を組む。
 * @param toolkit 墨の輪郭と筆線ビルダー
 * @param materials 構造物用マテリアル一式
 * @returns 門のグループと 2 本の柱グループ
 * @example
 * ```ts
 * const gate = yield* createScrollGate(toolkit, materials);
 * scene.add(gate.group);
 * ```
 */
export function* createScrollGate(
  toolkit: GateToolkit,
  materials: Pick<ScrollStructureMaterials, "wood" | "woodAcross" | "roof" | "door" | "cap">,
): Steps<ScrollGateResult> {
  const group = new Group();
  const posts: Group[] = [];

  const firstPost = present(GATE.posts[0]);
  const postTopRadius = firstPost[3] / 2;
  const postHeight = firstPost[4];
  const postGeo = new CylinderGeometry(postTopRadius, postTopRadius, postHeight, 18, 6);

  for (const [x, y, z] of GATE.posts) {
    const post = toolkit.createInkedMesh(postGeo, materials.wood, {
      width: 0.012,
      alpha: 0.95,
      dry: 0.5,
    });
    post.position.set(x, y, z);
    group.add(post);
    posts.push(post);
    yield;
  }

  for (const beam of GATE.beams) addBox(group, beam, materials.woodAcross);
  // constraint: 屋根板の下面との隙間をふさぐため、立体の腕木だけを上へ 2cm 伸ばす。墨の絵が読む GATE.arms は変えない
  for (const [x, y, z, w, h, d] of GATE.arms) {
    addBox(group, [x, y + 0.01, z, w, h + 0.02, d], materials.woodAcross);
  }
  addBox(group, GATE.ridge, materials.cap);

  const { door, roof } = GATE;
  for (const side of [-1, 1] as const) {
    addBox(
      group,
      [side * door.x, door.h / 2, GATE_Z - 0.08 - door.len / 2, 0.06, door.h, door.len],
      materials.door,
    );
  }

  const dy = roof.ridgeY - roof.eaveY;
  const slope = Math.hypot(roof.depth, dy);
  const tilt = Math.atan2(dy, roof.depth);
  const midY = (roof.ridgeY + roof.eaveY) / 2;
  const roofThickness = 0.12;
  for (const side of [1, -1] as const) {
    addBox(
      group,
      [0, midY, GATE_Z + (side * roof.depth) / 2, roof.halfW * 2, roofThickness, slope],
      materials.roof,
      side * tilt,
    );
  }

  yield;
  const strokes = createStrokeBuilder(3);
  for (const f of [1, -1] as const) {
    const ez = GATE_Z + f * 1.19;
    const rz = GATE_Z + f * 0.06;
    strokes.add(
      [
        [-2.4, 3.49, rz],
        [-1.6, 3.46, rz],
        [0, 3.455, rz],
        [1.6, 3.46, rz],
        [2.4, 3.49, rz],
      ],
      { width: 0.13, alpha: 0.95, dry: 0.6, taperIn: 0.05, taperOut: 0.12 },
    );
    strokes.add(
      [
        [-2.38, 2.63, ez],
        [-1.4, 2.6, ez],
        [0, 2.59, ez],
        [1.4, 2.6, ez],
        [2.38, 2.63, ez],
      ],
      { width: 0.085, alpha: 0.95, dry: 0.55, taperIn: 0.05, taperOut: 0.15 },
    );
    strokes.add(
      [
        [-2.2, 2.53, ez - f * 0.05],
        [0, 2.52, ez - f * 0.05],
        [2.2, 2.53, ez - f * 0.05],
      ],
      { width: 0.022, alpha: 0.6, dry: 0.8 },
    );
    for (const s of [-1, 1] as const) {
      strokes.add(
        [
          [s * 2.32, 3.44, rz],
          [s * 2.35, 3.05, GATE_Z + f * 0.6],
          [s * 2.36, 2.62, ez],
        ],
        { width: 0.065, alpha: 0.92, dry: 0.5, taperOut: 0.15 },
      );
    }
    yield;
    for (let k = 1; k < 22; k++) {
      const x = -2.3 + (4.6 * k) / 22;
      strokes.add(
        [
          [x, 3.4, GATE_Z + f * 0.1],
          [x + 0.012, 3.04, GATE_Z + f * 0.62],
          [x, 2.7, GATE_Z + f * 1.13],
        ],
        { width: 0.021, alpha: 0.72, dry: 0.6, segments: 7 },
      );
    }
    yield;
    for (const y of [2.39, 2.21] as const) {
      strokes.add(
        [
          [-1.12, y, GATE_Z + f * 0.11],
          [0, y + 0.005, GATE_Z + f * 0.11],
          [1.12, y, GATE_Z + f * 0.11],
        ],
        { width: 0.028, alpha: 0.9, dry: 0.5 },
      );
    }
    for (const s of [-1, 1] as const) {
      for (let k = 0; k < 4; k++) {
        const px = s * 1.25 + (k - 1.5) * 0.06;
        strokes.add(
          [
            [px, 2.45, GATE_Z + f * 0.135],
            [px + 0.004, 1.2, GATE_Z + f * 0.14],
            [px, 0.03 + k * 0.05, GATE_Z + f * 0.14],
          ],
          { width: 0.04, alpha: 0.6, dry: 0.95, taperOut: 0.3 },
        );
      }
    }
    yield;
  }
  for (const s of [-1, 1] as const) {
    for (const q of [-1, 1] as const) {
      const x = s * door.x + q * 0.035;
      const z0 = GATE_Z - 0.08;
      const z1 = z0 - door.len;
      strokes.add(
        [
          [x, door.h, z0],
          [x, door.h + 0.01, z1],
        ],
        { width: 0.022, alpha: 0.7 },
      );
      strokes.add(
        [
          [x, door.h, z1],
          [x, door.h / 2, z1],
          [x, 0, z1],
        ],
        { width: 0.026, alpha: 0.75 },
      );
      for (const y of [1.5, 0.7] as const) {
        strokes.add(
          [
            [x, y, z0],
            [x, y, z1],
          ],
          { width: 0.018, alpha: 0.6, dry: 0.7 },
        );
      }
    }
  }
  yield;
  group.add(toolkit.createStrokeMesh(strokes.build()));

  return { group, posts };
}

function* createWallSegment(
  segment: WallSegment,
  toolkit: Pick<InkToolkit, "createStrokeMesh">,
  materials: Pick<ScrollStructureMaterials, "plaster" | "cap">,
): Steps<Group> {
  const { length, angle, strokeCount } = wallSegmentTransform(segment);
  const group = new Group();

  const body = new Mesh(new BoxGeometry(length, WALL.h, WALL.t), materials.plaster);
  body.position.set(length / 2, WALL.h / 2, 0);
  group.add(body);

  const capBaseY = Math.min(WALL.h, WALL.roofY - 0.12) - 0.005;
  const capTopY = WALL.roofY + 0.09;
  const capHeight = capTopY - capBaseY;
  const capProfile = new Shape([
    new Vector2(-0.38, 0),
    new Vector2(0.38, 0),
    new Vector2(0.05, capHeight),
    new Vector2(-0.05, capHeight),
  ]);
  const capGeometry = new ExtrudeGeometry(capProfile, { depth: length, bevelEnabled: false });
  capGeometry.rotateY(Math.PI / 2);
  const capMesh = new Mesh(capGeometry, materials.cap);
  capMesh.position.set(0, capBaseY, 0);
  group.add(capMesh);

  const strokes = createStrokeBuilder(segment.seed);
  for (const f of [1, -1] as const) {
    for (let k = 0; k < strokeCount; k++) {
      const u0 = (length * k) / strokeCount - (k ? 0.25 : 0);
      const u1 = (length * (k + 1)) / strokeCount;
      const mid = (u0 + u1) / 2;
      strokes.add(
        [
          [u0, capBaseY + 0.025, f * 0.39],
          [mid, capBaseY + 0.01, f * 0.39],
          [u1, capBaseY + 0.025, f * 0.39],
        ],
        { width: 0.075, alpha: 0.95, dry: 0.65, taperIn: 0.05, taperOut: 0.2 },
      );
      strokes.add(
        [
          [u0, capTopY + 0.01, f * 0.06],
          [mid, capTopY + 0.02, f * 0.06],
          [u1, capTopY + 0.005, f * 0.06],
        ],
        { width: 0.05, alpha: 0.9, dry: 0.6, taperIn: 0.05, taperOut: 0.2 },
      );
      strokes.add(
        [
          [u0, WALL.h - 0.08, f * 0.17],
          [mid, WALL.h - 0.09, f * 0.17],
          [u1, WALL.h - 0.08, f * 0.17],
        ],
        { width: 0.02, alpha: 0.5, dry: 0.75 },
      );
      strokes.add(
        [
          [u0 + 0.1, 0.02, f * 0.17],
          [mid, 0.035, f * 0.17],
          [u1, 0.015, f * 0.17],
        ],
        { width: 0.03, alpha: 0.5, dry: 0.9 },
      );
      strokes.add(
        [
          [mid, WALL.h - 0.12, f * 0.165],
          [mid + 0.015, 0.8, f * 0.165],
          [mid - 0.01, 0.05, f * 0.165],
        ],
        { width: 0.016, alpha: 0.26, dry: 0.9 },
      );
      yield;
    }
  }
  group.add(toolkit.createStrokeMesh(strokes.build()));
  group.position.set(segment.ax, 0, segment.az);
  group.rotation.y = angle;
  return group;
}

/**
 * 門の左右・奥・両脇を囲む 5 枚の漆喰塀（腰の帯・笠木・筆線）をまとめて構築する。
 * @param toolkit 墨の筆線メッシュ生成
 * @param materials 塀に使う漆喰と笠木のマテリアル
 * @returns 5 枚の塀を収めたグループ
 * @example
 * ```ts
 * scene.add(yield* createScrollWalls(toolkit, materials));
 * ```
 */
export function* createScrollWalls(
  toolkit: Pick<InkToolkit, "createStrokeMesh">,
  materials: Pick<ScrollStructureMaterials, "plaster" | "cap">,
): Steps<Group> {
  const group = new Group();
  for (const segment of SCROLL_WALL_SEGMENTS) {
    group.add(yield* createWallSegment(segment, toolkit, materials));
    yield;
  }
  return group;
}

/**
 * 池をまたぐ反りのある板の橋（床・欄干・柱・橋脚・筆線）を構築する。
 * @param toolkit 墨の筆線メッシュ生成
 * @param materials 橋の床と木柱のマテリアル
 * @returns 橋のグループ
 * @example
 * ```ts
 * scene.add(yield* createScrollBridge(toolkit, materials));
 * ```
 */
export function* createScrollBridge(
  toolkit: Pick<InkToolkit, "createStrokeMesh">,
  materials: Pick<ScrollStructureMaterials, "bridge" | "wood">,
): Steps<Group> {
  const group = new Group();
  const deckGeo = new BufferGeometry();
  deckGeo.setAttribute("position", new Float32BufferAttribute(generateBridgeDeckPositions(), 3));
  deckGeo.computeVertexNormals();
  group.add(new Mesh(deckGeo, materials.bridge));

  const railPostGeo = new CylinderGeometry(0.05, 0.055, 0.78, 10);
  const pierGeo = new CylinderGeometry(0.075, 0.08, 1.0, 10);
  const strokes = createStrokeBuilder(71);

  const railCurve = (t: number, dy: number, count = 9): readonly Point3[] =>
    Array.from({ length: count }, (_, k) => {
      const s = -SCROLL_BRIDGE.half + (2 * SCROLL_BRIDGE.half * k) / (count - 1);
      return [s, bridgeDeckHeight(s) + dy, t] as const;
    });

  for (const side of [-1, 1] as const) {
    strokes.add(railCurve(side * (SCROLL_BRIDGE.w + 0.02), 0), {
      width: 0.07,
      alpha: 0.95,
      dry: 0.5,
      taperIn: 0.04,
      taperOut: 0.1,
    });
    strokes.add(railCurve(side * (SCROLL_BRIDGE.w + 0.02), -0.2), {
      width: 0.045,
      alpha: 0.9,
      dry: 0.55,
      taperIn: 0.04,
      taperOut: 0.1,
    });
    strokes.add(railCurve(side * (SCROLL_BRIDGE.w - 0.02), 0.62), {
      width: 0.085,
      alpha: 0.96,
      dry: 0.45,
      taperIn: 0.05,
      taperOut: 0.1,
    });
    strokes.add(railCurve(side * (SCROLL_BRIDGE.w - 0.02), 0.34), {
      width: 0.035,
      alpha: 0.85,
      dry: 0.6,
      taperIn: 0.05,
      taperOut: 0.1,
    });

    for (let k = 0; k <= 6; k++) {
      const s = -SCROLL_BRIDGE.half * 0.94 + (SCROLL_BRIDGE.half * 1.88 * k) / 6;
      const y = bridgeDeckHeight(s);
      const post = new Mesh(railPostGeo, materials.wood);
      post.position.set(s, y + 0.36, side * (SCROLL_BRIDGE.w - 0.02));
      group.add(post);
      strokes.add(
        [
          [s, y + 0.8, side * (SCROLL_BRIDGE.w - 0.02)],
          [s, y - 0.05, side * (SCROLL_BRIDGE.w - 0.02)],
        ],
        { width: 0.12, alpha: 0.85, dry: 0.55, taperIn: 0.05, taperOut: 0.15 },
      );
    }

    for (const s of [-2.1, 2.1] as const) {
      const pier = new Mesh(pierGeo, materials.wood);
      pier.position.set(s, 0.35, side * SCROLL_BRIDGE.w * 0.8);
      group.add(pier);
    }
    yield;
  }

  for (let k = 1; k < 34; k++) {
    const s = -SCROLL_BRIDGE.half + (2 * SCROLL_BRIDGE.half * k) / 34;
    const y = bridgeDeckHeight(s) + 0.01;
    strokes.add(
      [
        [s, y, -SCROLL_BRIDGE.w],
        [s, y, SCROLL_BRIDGE.w],
      ],
      { flat: true, width: 0.02, alpha: 0.6, dry: 0.7, segments: 5 },
    );
  }

  yield;
  group.add(toolkit.createStrokeMesh(strokes.build()));
  group.position.set(SCROLL_BRIDGE.x, 0, SCROLL_BRIDGE.z);
  group.rotation.y = -Math.atan2(SCROLL_BRIDGE.dz, SCROLL_BRIDGE.dx);
  return group;
}
