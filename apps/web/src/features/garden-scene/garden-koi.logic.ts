import { SCROLL_POND, SCROLL_SAND, isInSand } from "./garden-layout.logic";
import { type ScrollPose } from "./scroll-camera.logic";

/** 池と砂の上の場所 */
export type KoiSpot = "pond" | "sand";

/** 鯉 1 匹の位置（m）、向き（rad）、速さ（m/s）、尾を振る位相、大きさの倍率 */
export type Koi = Readonly<{
  x: number;
  z: number;
  heading: number;
  speed: number;
  phase: number;
  size: number;
}>;

/** 波紋か砂の輪。`age` は付けてからの秒数 */
export type KoiRing = Readonly<{ spot: KoiSpot; x: number; z: number; age: number }>;

/** 鯉が集まる場所と、残りの秒数 */
type Lure = Readonly<{ x: number; z: number; left: number }>;

/** 鯉と、波紋と砂の輪の状態 */
export type KoiState = Readonly<{
  fish: readonly Koi[];
  /** 枠の数は変わらない。使っていない枠は null */
  rings: readonly (KoiRing | null)[];
  /** 次に使う枠 */
  next: number;
  lure: Lure | null;
}>;

/**
 * 描画の要求。0 は描かなくてよい、1 は待機の間隔で描く、2 は毎コマ描く。
 */
export type KoiDemand = 0 | 1 | 2;

const FISH_COUNT = 6;
const RING_SLOTS = 4;
const POND_RING_SECONDS = 3.4;
const SAND_RING_SECONDS = 11;
/** 砂の輪が広がりきる秒数と、薄れ始める秒数。間は絵が変わらない */
const SAND_SPREAD_SECONDS = 2.2;
const SAND_FADE_SECONDS = 8;
const LURE_SECONDS = 5;
/** 砂の超楕円の内側とみなす半径の倍率。縁の石の上は押せないようにする */
const SAND_TOUCH_SCALE = 0.965;
/** 画面を押して届く距離の上限（m）。奥の池は小さく、押したつもりの無い操作になる */
const REACH_METERS = 22;

const inPond = (x: number, z: number, scale = 1): boolean =>
  ((x - SCROLL_POND.x) / (SCROLL_POND.rx * scale)) ** 2 +
    ((z - SCROLL_POND.z) / (SCROLL_POND.rz * scale)) ** 2 <
  1;

/**
 * 地面の点が、池か砂のどちらの上かを返す。
 * @param x ワールドの x 座標（m）
 * @param z ワールドの z 座標（m）
 * @example
 * ```ts
 * spotAt(8, -29.4); // "pond"
 * ```
 */
export function spotAt(x: number, z: number): KoiSpot | null {
  if (inPond(x, z)) return "pond";
  return isInSand(x, z, SAND_TOUCH_SCALE) ? "sand" : null;
}

/**
 * 6 匹を池の中に並べた初期状態を返す。
 * @example
 * ```ts
 * initialKoiState().fish.length; // 6
 * ```
 */
export function initialKoiState(): KoiState {
  const fish = Array.from({ length: FISH_COUNT }, (_, i): Koi => {
    const angle = (i / FISH_COUNT) * Math.PI * 2;
    return {
      x: SCROLL_POND.x - 1.2 + Math.cos(angle) * 2.3,
      z: SCROLL_POND.z + 0.4 + Math.sin(angle) * 1.5,
      heading: angle + 1.6,
      speed: 0.3,
      phase: i * 2,
      size: 0.78 + (i % 3) * 0.13,
    };
  });
  return { fish, rings: Array.from({ length: RING_SLOTS }, () => null), next: 0, lure: null };
}

/**
 * 地面の点を押したときの状態を返す。池なら波紋を出して鯉を集め、砂なら輪の模様を付ける。
 * 枠は順に使い回す。
 * @param still アニメーションがオフ。何も付けない
 * @returns 次の状態。池でも砂でもないときと、`still` のときは null
 */
export function touchKoi(state: KoiState, x: number, z: number, still: boolean): KoiState | null {
  const spot = spotAt(x, z);
  if (still || spot === null) return null;
  const rings = state.rings.with(state.next, { spot, x, z, age: 0 });
  return {
    fish: state.fish,
    rings,
    next: (state.next + 1) % rings.length,
    lure: spot === "pond" ? { x, z, left: LURE_SECONDS } : state.lure,
  };
}

function swim(fish: Koi, index: number, lure: Lure | null, dt: number): Koi {
  let want = fish.heading + Math.sin(fish.phase * 0.37 + index) * 0.5;
  let pace = 0.26 + 0.1 * Math.sin(fish.phase * 0.2 + index);
  if (lure) {
    const angle = (index / FISH_COUNT) * Math.PI * 2;
    const tx = lure.x + Math.cos(angle) * 0.5;
    const tz = lure.z + Math.sin(angle) * 0.5;
    want = Math.atan2(tx - fish.x, tz - fish.z);
    pace = Math.hypot(tx - fish.x, tz - fish.z) > 0.35 ? 1.3 : 0.12;
  } else if (
    !inPond(fish.x + Math.sin(fish.heading) * 0.8, fish.z + Math.cos(fish.heading) * 0.8, 0.86)
  ) {
    want = Math.atan2(SCROLL_POND.x - 0.8 - fish.x, SCROLL_POND.z - fish.z) + 0.5;
  }
  const turn = Math.atan2(Math.sin(want - fish.heading), Math.cos(want - fish.heading));
  const heading = fish.heading + Math.max(-1, Math.min(1, turn)) * dt * (lure ? 3.4 : 1.1);
  const speed = fish.speed + (pace - fish.speed) * Math.min(1, dt * 2.5);
  const phase = fish.phase + dt * (2 + speed * 7);
  const x = fish.x + Math.sin(heading) * speed * dt;
  const z = fish.z + Math.cos(heading) * speed * dt;
  const inside = inPond(x, z, 0.93);
  return { ...fish, x: inside ? x : fish.x, z: inside ? z : fish.z, heading, speed, phase };
}

const ringSeconds = (spot: KoiSpot): number =>
  spot === "sand" ? SAND_RING_SECONDS : POND_RING_SECONDS;

const ringMoves = ({ spot, age }: KoiRing): boolean =>
  spot === "pond" || age < SAND_SPREAD_SECONDS || age > SAND_FADE_SECONDS;

/**
 * 鯉と輪の 1 コマを進める。
 * @param dt 前のコマからの秒数
 * @param near 池が見える場所にいる。いないときは鯉を進めない
 * @param still アニメーションがオフ。何も進めず、その場で止める
 * @returns 次の状態と、描画の要求
 */
export function stepKoi(
  state: KoiState,
  dt: number,
  near: boolean,
  still: boolean,
): Readonly<{ state: KoiState; demand: KoiDemand }> {
  if (still) return { state, demand: 0 };
  const rings = state.rings.map((ring) => {
    if (!ring) return null;
    const age = ring.age + dt;
    return age > ringSeconds(ring.spot) ? null : { ...ring, age };
  });
  const left = state.lure ? state.lure.left - dt : 0;
  const lure = state.lure && left > 0 ? { ...state.lure, left } : null;
  const fish = near ? state.fish.map((koi, i) => swim(koi, i, lure, dt)) : state.fish;
  const shown = rings.filter((ring) => ring !== null);
  const demand = shown.some(ringMoves) ? 2 : near || shown.length > 0 ? 1 : 0;
  return { state: { fish, rings, next: state.next, lure }, demand };
}

/**
 * 画面の点から見える、地面（`y = 0`）の点を返す。
 * カメラは、向きを `YXZ` の順に回し、画面の中央を `px` と `py` の割合だけずらす。
 * @param pose カメラの姿勢
 * @param view canvas の大きさ（CSS の px）
 * @param point canvas の左上からの位置（CSS の px）
 * @returns 地面の点。空を指すときと、届く距離より遠いときは null
 * @example
 * ```ts
 * const view = { width: 375, height: 812, wide: false };
 * floorPointAt(scrollPose(0, view), view, { x: 187, y: 700 });
 * ```
 */
export function floorPointAt(
  pose: ScrollPose,
  view: Readonly<{ width: number; height: number }>,
  point: Readonly<{ x: number; y: number }>,
): Readonly<{ x: number; z: number }> | null {
  const halfHeight = Math.tan((pose.fov * Math.PI) / 360);
  const halfWidth = (halfHeight * view.width) / view.height;
  // constraint: `place` は `setViewOffset` で画面の中央をずらすので、`px` と `py` の 2 倍を引かないと、押した位置と地面の点がずれる
  const right = halfWidth * ((point.x / view.width) * 2 - 1 - 2 * pose.px);
  const up = halfHeight * (1 - (point.y / view.height) * 2 - 2 * pose.py);
  const dy = up * Math.cos(pose.pitch) + Math.sin(pose.pitch);
  const forward = up * Math.sin(pose.pitch) - Math.cos(pose.pitch);
  if (dy >= 0) return null;
  const dx = right * Math.cos(pose.yaw) + forward * Math.sin(pose.yaw);
  const dz = -right * Math.sin(pose.yaw) + forward * Math.cos(pose.yaw);
  const t = pose.y / -dy;
  if (t * Math.hypot(dx, dy, dz) > REACH_METERS) return null;
  return { x: pose.x + dx * t, z: pose.z + dz * t };
}
