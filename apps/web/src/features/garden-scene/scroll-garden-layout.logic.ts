import { CAM0, GATE_Z, STEP_R, STEPS, WALL, type Vec2, type Vec3 } from "../../domain/layout";
import { present } from "../../shared/lib/present.logic";
import { introFov } from "./garden-camera.logic";
import { type Point3 } from "./ink-geometry.logic";

/** 新しい庭の敷地境界（m） */
const SCROLL_BOUNDS = {
  x0: -14.4,
  x1: 14.4,
  z0: -37.4,
  z1: 13,
} as const;

/** 地面の下絵マスクが覆う範囲（m） */
export const SCROLL_GROUND_BOUNDS = {
  x0: -20,
  z0: -42,
  w: 40,
  h: 58,
} as const;

/** 枯山水の砂場の中心と半径（m） */
export const SCROLL_SAND = {
  x: 8.1,
  z: -10.4,
  rx: 4.9,
  rz: 3.7,
} as const;

/** 池の中心と楕円半径（m） */
export const SCROLL_POND = {
  x: 8,
  z: -29.4,
  rx: 5.6,
  rz: 3.7,
} as const;

/** 反りのある板の橋の配置と寸法（m） */
export const SCROLL_BRIDGE = {
  x: 8,
  z: -29.4,
  dx: 0.64,
  dz: 0.768,
  half: 4.9,
  w: 0.75,
  h: 1.05,
} as const;

const EXTRA_STEPS: readonly Vec2[] = [
  [-0.1, -1.7],
  [0.35, -2.9],
  [1.15, -3.9],
  [1.95, -4.9],
  [2.2, -6.2],
  [1.5, -7.3],
  [0.5, -8.3],
  [-0.45, -9.4],
  [-1.1, -10.7],
  [-1.4, -12],
  [-1.7, -13.3],
  [-2.2, -14.6],
  [-1.7, -16.1],
  [-0.9, -17.4],
  [-0.2, -18.7],
  [0.25, -20.1],
  [0.6, -21.5],
  [1.0, -22.8],
  [1.7, -24.1],
  [2.0, -25.6],
  [2.1, -27.2],
  [2.2, -28.8],
  [2.5, -30.4],
  [3.2, -31.9],
  [4.1, -33.2],
  [-0.3, -5.6],
  [-0.7, -7.2],
];

/** 庭の飛び石の中心一覧（m）。先頭 8 個は `domain/layout.ts` の `STEPS` と一致する */
export const SCROLL_STEPS: readonly Vec2[] = [...STEPS, ...EXTRA_STEPS];

/**
 * 飛び石の連番に対応する基準半径（m）を返す。
 * 先頭 `STEPS.length` 個は墨の絵とそろえるため `STEP_R` に固定し、9 個目以降だけゆらぎを付ける。
 * @param index `SCROLL_STEPS` 内の 0 始まりの連番
 * @returns 飛び石の基準半径（m）
 * @example
 * ```ts
 * steppingStoneRadius(0); // STEP_R
 * ```
 */
export function steppingStoneRadius(index: number): number {
  if (index < STEPS.length) return STEP_R;
  return STEP_R * (0.9 + 0.25 * Math.abs(Math.sin(index * 7.3)));
}

/** 塀 1 区間の始点・終点・筆線シード */
export type WallSegment = Readonly<{
  ax: number;
  az: number;
  bx: number;
  bz: number;
  seed: number;
}>;

const BACK_WALL_Z = SCROLL_BOUNDS.z0 - 0.6;
const SIDE_WALL_X = 15;

/** 門の左右・奥・両脇を囲む 5 枚の塀 */
export const SCROLL_WALL_SEGMENTS: readonly WallSegment[] = [
  { ax: -WALL.x0, az: GATE_Z, bx: -WALL.x1, bz: GATE_Z, seed: 10 },
  { ax: WALL.x0, az: GATE_Z, bx: WALL.x1, bz: GATE_Z, seed: 12 },
  { ax: -WALL.x1, az: BACK_WALL_Z, bx: WALL.x1, bz: BACK_WALL_Z, seed: 17 },
  { ax: -SIDE_WALL_X, az: GATE_Z, bx: -SIDE_WALL_X, bz: BACK_WALL_Z, seed: 20 },
  { ax: SIDE_WALL_X, az: GATE_Z, bx: SIDE_WALL_X, bz: BACK_WALL_Z, seed: 22 },
];

/** 石 1 個の配置と形状の指定 */
export type RockSpec = Readonly<{
  seed: number;
  x: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  sink?: number;
  detail?: number;
  cuts?: number;
}>;

/** 門前の石 */
export const GATE_ROCKS: readonly RockSpec[] = [
  { seed: 4, x: -2.6, z: 3.65, sx: 0.54, sy: 0.4, sz: 0.42 },
  { seed: 9, x: -3.24, z: 3.65, sx: 0.25, sy: 0.17, sz: 0.2 },
];

/** 枯山水の砂場に据える石 */
export const SAND_ROCKS: readonly RockSpec[] = [
  { seed: 55, x: 8.8, z: -11.2, sx: 0.95, sy: 1.55, sz: 0.75, sink: 0.2 },
  { seed: 63, x: 7.35, z: -10.55, sx: 0.62, sy: 0.62, sz: 0.5, sink: 0.2 },
  { seed: 58, x: 10.1, z: -10.3, sx: 0.5, sy: 0.42, sz: 0.46, sink: 0.2 },
  { seed: 71, x: 5.6, z: -9.1, sx: 0.36, sy: 0.26, sz: 0.3, sink: 0.2 },
];

/** 枯山水の輪の砂紋を巡らせる石の島 `[cx, cz, rx, rz]`（m） */
export const SAND_ISLES: readonly (readonly [number, number, number, number])[] = [
  [8.85, -10.95, 1.75, 1.15],
  [5.6, -9.1, 0.55, 0.45],
];

/** 庭の各地に置く景石 */
export const SCENIC_ROCKS: readonly RockSpec[] = [
  { seed: 31, x: -10.3, z: -20.4, sx: 0.75, sy: 0.7, sz: 0.6 },
  { seed: 35, x: -11.4, z: -19.9, sx: 0.42, sy: 0.34, sz: 0.4 },
  { seed: 37, x: -5.6, z: -20.6, sx: 0.42, sy: 0.3, sz: 0.36 },
  { seed: 44, x: -7.2, z: -6.9, sx: 0.7, sy: 0.75, sz: 0.55 },
  { seed: 47, x: -6.1, z: -6.4, sx: 0.34, sy: 0.26, sz: 0.3 },
  { seed: 83, x: 2.6, z: -21.3, sx: 0.42, sy: 0.34, sz: 0.36 },
  { seed: 85, x: -1.6, z: -23.6, sx: 0.5, sy: 0.6, sz: 0.42 },
];

/** 地面の下絵マスクへ描く苔スポットの位置と大きさ */
export type MossSpot = Readonly<{
  x: number;
  z: number;
  radius: number;
  aspect?: number;
  strength?: number;
}>;

/** 確認用場面で切り替える視点の名前 */
export type ScrollView = "gate" | "sand" | "pond";

/** カメラの位置・向き・画角の組 */
export type ScrollCameraPose = Readonly<{
  position: Vec3;
  yaw: number;
  pitch: number;
  fov: number;
}>;

const SCROLL_VIEWS: readonly ScrollView[] = ["gate", "sand", "pond"];

/**
 * URL クエリ文字列から確認用の視点名を読み取る。想定外の値は既定の `"gate"` にする。
 * @param search `location.search` 形式のクエリ文字列
 * @returns 確認用の視点名
 * @example
 * ```ts
 * parseScrollView("?garden=scroll&view=pond"); // "pond"
 * ```
 */
export function parseScrollView(search: string): ScrollView {
  const value = new URLSearchParams(search).get("view");
  return SCROLL_VIEWS.find((view) => view === value) ?? "gate";
}

/**
 * 確認用の視点と画面サイズから、カメラの位置・向き・画角を返す。
 * `"gate"` は `domain/layout.ts` の `CAM0` と `introFov` を使う。
 * @param view 確認用の視点名
 * @param width 画面の幅（px）
 * @param height 画面の高さ（px）
 * @returns カメラの姿勢と画角
 * @example
 * ```ts
 * scrollCameraPose("gate", 1280, 800);
 * ```
 */
export function scrollCameraPose(
  view: ScrollView,
  width: number,
  height: number,
): ScrollCameraPose {
  const portrait = width < height;
  const insideFov = portrait ? 68 : 55;
  switch (view) {
    case "gate":
      return {
        position: CAM0.pos,
        yaw: 0,
        pitch: 0,
        fov: introFov(width, height),
      };
    case "sand":
      return {
        position: [2.7, 1.55, -5.5],
        yaw: -0.815,
        pitch: 0,
        fov: insideFov,
      };
    case "pond":
      return {
        position: [1.6, 1.55, -24.4],
        yaw: -0.938,
        pitch: 0,
        fov: insideFov,
      };
  }
}

/**
 * ワールド座標 `(x, z)` を、橋の長さ方向 `s` と幅方向 `t` の局所座標（m）へ変換する。
 * @param x ワールドの x 座標（m）
 * @param z ワールドの z 座標（m）
 * @returns `[s, t]`（m）
 * @example
 * ```ts
 * bridgeAlong(8, -29.4); // [0, 0]
 * ```
 */
export function bridgeAlong(x: number, z: number): readonly [number, number] {
  const rx = x - SCROLL_BRIDGE.x;
  const rz = z - SCROLL_BRIDGE.z;
  return [
    rx * SCROLL_BRIDGE.dx + rz * SCROLL_BRIDGE.dz,
    -rx * SCROLL_BRIDGE.dz + rz * SCROLL_BRIDGE.dx,
  ];
}

/**
 * 点 `(x, z)` が橋の床の範囲内にあるかを判定する。
 * @param x ワールドの x 座標（m）
 * @param z ワールドの z 座標（m）
 * @param margin 幅方向の余白（m、負の値で判定幅を広げる）
 * @returns 橋の上なら `true`
 * @example
 * ```ts
 * isOnBridge(8, -29.4); // true
 * ```
 */
export function isOnBridge(x: number, z: number, margin = 0): boolean {
  const [s, t] = bridgeAlong(x, z);
  return Math.abs(s) < SCROLL_BRIDGE.half && Math.abs(t) < SCROLL_BRIDGE.w - margin;
}

/**
 * 橋の長さ方向の局所座標 `s` における床上面の高さ（m）を返す。
 * @param s 橋の中心からの距離（m）
 * @returns 床上面の y 座標（m）
 * @example
 * ```ts
 * bridgeDeckHeight(0); // 1.11
 * ```
 */
export function bridgeDeckHeight(s: number): number {
  return SCROLL_BRIDGE.h * (1 - (s / SCROLL_BRIDGE.half) ** 2) + 0.06;
}

const BRIDGE_DECK_SEGMENTS = 26;
const BRIDGE_DECK_THICKNESS = 0.2;

/**
 * 反りのある板の橋の床ジオメトリ用に、面ごとの法線が鋭く出る非インデックス頂点配列を生成する。
 * @returns 三角形 3 頂点ごとの `[x, y, z]` 配列
 * @example
 * ```ts
 * const positions = generateBridgeDeckPositions();
 * ```
 */
export function generateBridgeDeckPositions(): Float32Array {
  const ringVertices: Point3[] = [];
  const crossSection: readonly (readonly [number, number])[] = [
    [-SCROLL_BRIDGE.w, 0],
    [SCROLL_BRIDGE.w, 0],
    [SCROLL_BRIDGE.w, -BRIDGE_DECK_THICKNESS],
    [-SCROLL_BRIDGE.w, -BRIDGE_DECK_THICKNESS],
  ];
  for (let k = 0; k <= BRIDGE_DECK_SEGMENTS; k++) {
    const s = -SCROLL_BRIDGE.half + (2 * SCROLL_BRIDGE.half * k) / BRIDGE_DECK_SEGMENTS;
    const y = bridgeDeckHeight(s);
    for (const [t, dy] of crossSection) {
      ringVertices.push([s, y + dy, t]);
    }
  }
  const positions: number[] = [];
  const pushVertex = (index: number): void => {
    const [vx, vy, vz] = present(ringVertices[index]);
    positions.push(vx, vy, vz);
  };
  for (let k = 0; k < BRIDGE_DECK_SEGMENTS; k++) {
    for (let j = 0; j < 4; j++) {
      const a = k * 4 + j;
      const b = k * 4 + ((j + 1) % 4);
      pushVertex(a);
      pushVertex(b);
      pushVertex(a + 4);
      pushVertex(b);
      pushVertex(b + 4);
      pushVertex(a + 4);
    }
  }
  return new Float32Array(positions);
}

/**
 * 点 `(x, z)` が枯山水の超楕円の内側にあるかを判定する。
 * @param x ワールドの x 座標（m）
 * @param z ワールドの z 座標（m）
 * @param scale 半径の倍率（既定は 1）
 * @returns 砂場の内側なら `true`
 * @example
 * ```ts
 * isInSand(8.1, -10.4); // true
 * ```
 */
export function isInSand(x: number, z: number, scale = 1): boolean {
  const rx = SCROLL_SAND.rx * scale;
  const rz = SCROLL_SAND.rz * scale;
  const dx = Math.abs(x - SCROLL_SAND.x);
  const dz = Math.abs(z - SCROLL_SAND.z);
  return (dx / rx) ** 3 + (dz / rz) ** 3 < 1;
}

/**
 * 点 `(x, z)` が枯山水の石の島を囲む輪の砂紋領域の内側にあるかを判定する。
 * @param x ワールドの x 座標（m）
 * @param z ワールドの z 座標（m）
 * @param rings 輪の本数
 * @param step 輪の間隔（m）
 * @returns いずれかの島の輪の内側なら `true`
 * @example
 * ```ts
 * isInSandIsleRing(8.85, -10.95, 5, 0.17); // true
 * ```
 */
export function isInSandIsleRing(x: number, z: number, rings: number, step: number): boolean {
  const pad = rings * step;
  return SAND_ISLES.some(
    ([cx, cz, rx, rz]) => ((x - cx) / (rx + pad)) ** 2 + ((z - cz) / (rz + pad)) ** 2 < 1,
  );
}

/**
 * 石の高さ倍率 `sy` と埋め込み割合 `sink` から、地面に沈めた配置 y 座標（m）を求める。
 * @param sy 石の y 軸半径倍率（m）
 * @param sink 地面へ沈める割合（既定は 0.28）
 * @returns 配置する中心の y 座標（m）
 * @example
 * ```ts
 * rockGroundY(0.4, 0.28); // 0.24
 * ```
 */
export function rockGroundY(sy: number, sink = 0.28): number {
  return sy * (1 - sink) - sy * 0.12;
}

/**
 * 塀 1 区間の長さ・向き（y 軸回転）・筆線を割る区間数を計算する。
 * @param segment 塀 1 区間の始点と終点
 * @returns 長さ（m）、回転角（rad）、筆線分割数
 * @example
 * ```ts
 * wallSegmentTransform({ ax: 1.38, az: 3, bx: 16, bz: 3, seed: 12 });
 * ```
 */
export function wallSegmentTransform(segment: WallSegment): Readonly<{
  length: number;
  angle: number;
  strokeCount: number;
}> {
  const dx = segment.bx - segment.ax;
  const dz = segment.bz - segment.az;
  const length = Math.hypot(dx, dz);
  return {
    length,
    angle: Math.atan2(-dz, dx),
    strokeCount: Math.max(2, Math.round(length / 5)),
  };
}

/** 庭の木の位置 `[x, z]`、大きさ、枝を伸ばす向き、松か、足す枝の数 */
export const SCROLL_TREES: readonly (readonly [number, number, number, 1 | -1, boolean, number])[] =
  [
    [-9, -11.2, 1.35, 1, true, 2],
    [6.4, -1.4, 1, -1, true, 1],
    [5.9, -4.2, 1.25, -1, true, 1],
    [-3.3, -3.2, 1.3, 1, true, 1],
    [-6.4, -7.9, 1.4, 1, false, 3],
    [2.6, -11.3, 1.5, -1, false, 3],
    [-7.8, -21.8, 2.3, 1, true, 4],
    [-12, -25.6, 1.8, 1, true, 2],
    [-4.4, -27, 1.6, -1, true, 1],
    [-12.6, -17.2, 1.5, 1, true, 1],
    [12.6, -17.6, 1.5, -1, true, 2],
    [12.7, -24.2, 1.6, -1, false, 3],
    [4.9, -35.6, 1.5, 1, false, 2],
    [-2.6, -34, 1.6, 1, true, 1],
    [12.6, -35.3, 1.4, -1, true, 1],
    [-10.5, -33.2, 1.5, 1, false, 2],
    [-12.2, -4.2, 1.3, 1, false, 2],
    [12.4, -4.6, 1.3, -1, false, 2],
  ];

/** 幹が通る点と、枝の付く位置 `[幹の上の割合, x, z, 大きさ]`。大きさ 1 の木の値 */
export const TREE_TRUNK: readonly Vec3[] = [
  [0, -0.1, 0],
  [0.12, 0.7, 0],
  [-0.15, 1.5, 0.1],
  [0.35, 2.3, 0],
  [0.9, 2.9, -0.1],
];
export const TREE_PADS: readonly (readonly [number, number, number, number])[] = [
  [0.55, 1.2, 0.25, 0.9],
  [0.68, -0.9, 0.1, 0.75],
  [0.8, 1.6, -0.2, 1],
  [0.92, 0.2, 0.35, 0.7],
  [1, 1.25, 0.05, 0.8],
];

/** 石灯籠の `[x, z, 大きさ, 向き]` */
export const SCROLL_LANTERNS: readonly (readonly [number, number, number, number])[] = [
  [-1.9, -4.7, 0.95, 0.3],
  [13, -31.6, 1.25, 0.8],
  [3.6, -22, 0.9, 1.2],
];

const moss = (x: number, z: number, radius: number, aspect = 0.7, strength = 1): MossSpot => ({
  x,
  z,
  radius,
  aspect,
  strength,
});

/** 地面の苔のにじみ。草の房も、この範囲に生やす */
export const SCROLL_MOSS: readonly MossSpot[] = [
  moss(-3.3, -3.4, 2.6),
  moss(-6.6, -7.6, 3.4),
  moss(6.3, -2.6, 3.2, 0.8),
  moss(2.9, -11.6, 2),
  moss(-8, -21.4, 4.8, 0.62),
  moss(-12, -25, 3.2),
  moss(-4.4, -27, 2.4),
  moss(-9, -11.2, 2.6),
  moss(-12.4, -17, 2.4),
  moss(12.6, -17.4, 2.8),
  moss(12.8, -24.4, 2.4),
  moss(8.85, -10.95, 1.65, 0.62),
  moss(5.6, -9.1, 0.5, 0.8),
  moss(12.8, -31.5, 2),
  moss(4.9, -35.4, 2.2),
  moss(-2.6, -34, 2.4),
  moss(-10.6, -33, 2.8),
  moss(3.4, -21.8, 1.5),
  moss(-12, -4.4, 2.6),
  moss(12.4, -4.6, 2.6),
  moss(-1.9, -4.6, 1),
  moss(-1.6, -23.6, 1.3),
  moss(12.6, -35.2, 2.2),
];

/** 秋のすすきと、夏の菖蒲を生やす場所 `[x, z]` */
export const SUSUKI_SPOTS: readonly Vec2[] = [
  [-4, -22.6],
  [-9.8, -19],
  [3, -27.9],
  [12.7, -29],
  [-5, -8.8],
  [4.6, -3.1],
  [2.5, -33.8],
];
export const IRIS_SPOTS: readonly Vec2[] = [
  [4, -26.8],
  [3.2, -28.2],
  [2.9, -30.4],
  [10.9, -25.9],
  [6.6, -25.7],
  [-4.2, -21.6],
  [3.5, -5.6],
];

/**
 * 場面の時刻を 1 フレーム分進める。アニメーションがオフの間は進めず、舞う物と霞と水面をその場で止める。
 * @param seconds 今の場面の時刻（s）
 * @param delta 前のフレームからの時間（s）
 * @param paused アニメーションがオフなら true
 * @returns 次に描く場面の時刻（s）
 * @example
 * ```ts
 * advanceSimTime(3, 0.016, true); // 3
 * ```
 */
export function advanceSimTime(seconds: number, delta: number, paused: boolean): number {
  return paused ? seconds : seconds + delta;
}
