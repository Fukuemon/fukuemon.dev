import { INTRO } from "../../domain/intro-timing";
import { present } from "../../shared/lib/present.logic";
import { enterProgress, introFov } from "./garden-camera.logic";

/** カメラの位置、向き（ラジアン）、画面の中央からのずらし（画面に対する割合）、画角（度） */
export type ScrollPose = Readonly<{
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  px: number;
  py: number;
  fov: number;
}>;

/** 場所を移る動きの計画 */
export type Flight = Readonly<{
  from: number;
  to: number;
  fromYaw: number;
  fromPxOffset: number;
  fromPyOffset: number;
  fromAlpha: number;
  fromVeil: number;
  ms: number;
}>;

/** 中断した瞬間のカメラの姿勢と、道筋の姿勢との差 */
export type PoseOffset = Readonly<{
  yaw: number;
  px: number;
  py: number;
}>;

/** 姿勢の差が無い状態 */
export const ZERO_POSE_OFFSET: PoseOffset = { yaw: 0, px: 0, py: 0 };

/** 場所を移る途中の 1 コマの状態 */
export type FlightFrame = Readonly<{
  done: boolean;
  swapped: boolean;
  progress: number;
  yaw: number;
  alpha: number;
  veil: number;
  pose: ScrollPose;
}>;

/** 画面の大きさ。`wide` は、CSS と同じ条件で判定した広い画面かどうか */
type Viewport = Readonly<{ width: number; height: number; wide: boolean }>;
type SectionBox = Readonly<{ top: number; height: number }>;
type Mark = readonly [scrollY: number, progress: number];
type Point = readonly [x: number, z: number];

/** カメラの道筋の [進み具合, x, z] */
const TRACK: readonly (readonly [number, number, number])[] = [
  [0, 2.7, -5.5],
  [0.33, 1.1, -8.3],
  [0.66, -1.1, -11.6],
  [1, -2.4, -15.2],
  [1.33, -1.3, -18.1],
  [1.66, 0.2, -21.3],
  [2, 1.6, -24.4],
  [2.35, 2.1, -26.3],
];
/** 左右の向きの [進み具合, ラジアン] */
const YAWS: readonly (readonly [number, number])[] = [
  [0, -0.815],
  [0.06, -0.8],
  [1, 0.714],
  [1.06, 0.7],
  [2, -0.938],
  [2.35, -1.1],
];
const DRIFT = [0.05, 0.06, 0.35] as const;
const LAST = 2 + DRIFT[2];
const END = { x: -0.6, y: 5.4, z: -20.4, yaw: -0.7, pitch: -0.25 } as const;
const EYE = 1.55;
const TRACK_POINTS: readonly Point[] = TRACK.map(([, x, z]) => [x, z]);

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const smooth = (x: number): number => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};
const glide = (x: number): number => {
  const k = clamp01(x);
  return k * k * k * (k * (k * 6 - 15) + 10);
};

/** 3 次の曲線の、区間 b〜c の位置 t（0〜1）の値 */
function hermite(
  [a, b, c, d]: readonly [number, number, number, number],
  [before, span, after]: readonly [number, number, number],
  t: number,
): number {
  const t1 = ((b - a) / before - (c - a) / (before + span) + (c - b) / span) * span;
  const t2 = ((c - b) / span - (d - b) / (span + after) + (d - c) / after) * span;
  return b + t1 * t + (3 * (c - b) - 2 * t1 - t2) * t * t + (2 * (b - c) + t1 + t2) * t * t * t;
}

/** 点の列を通る、求心の Catmull-Rom の曲線の上の点 */
function pointOn(points: readonly Point[], t: number): Point {
  const n = points.length;
  const at = (i: number): Point => present(points[i]);
  const s = clamp01(t) * (n - 1);
  const i = Math.min(n - 2, Math.floor(s));
  const b = at(i);
  const c = at(i + 1);
  const a: Point = i > 0 ? at(i - 1) : [2 * b[0] - c[0], 2 * b[1] - c[1]];
  const d: Point = i < n - 2 ? at(i + 2) : [2 * c[0] - b[0], 2 * c[1] - b[1]];
  const gap = (p: Point, q: Point): number => Math.sqrt(Math.hypot(p[0] - q[0], p[1] - q[1]));
  const steps = [gap(a, b), gap(b, c), gap(c, d)] as const;
  return [
    hermite([a[0], b[0], c[0], d[0]], steps, s - i),
    hermite([a[1], b[1], c[1], d[1]], steps, s - i),
  ];
}

/** 値 q を含む区間の番号と、区間の中の割合 */
function segmentAt(
  stops: readonly (readonly number[])[],
  q: number,
): readonly [index: number, ratio: number] {
  let i = 0;
  while (i < stops.length - 2 && q > present(stops[i + 1]?.[0])) i++;
  const from = present(stops[i]?.[0]);
  const to = present(stops[i + 1]?.[0]);
  return [i, clamp01((q - from) / (to - from))];
}

function yawAt(q: number): number {
  const [i, k] = segmentAt(YAWS, q);
  return mix(present(YAWS[i])[1], present(YAWS[i + 1])[1], smooth(k));
}

const between = (a: ScrollPose, b: ScrollPose, k: number): ScrollPose => ({
  x: mix(a.x, b.x, k),
  y: mix(a.y, b.y, k),
  z: mix(a.z, b.z, k),
  yaw: mix(a.yaw, b.yaw, k),
  pitch: mix(a.pitch, b.pitch, k),
  px: mix(a.px, b.px, k),
  py: mix(a.py, b.py, k),
  fov: mix(a.fov, b.fov, k),
});

/**
 * 進み具合と画面の大きさから、カメラの姿勢を求める。
 * 場面の間では景色を画面の中央へ寄せ、横長の画面のプロフィールではカメラを少し右へ向ける。
 * @param q 進み具合（0 プロフィール、1 経歴、2 ポートフォリオ、3 巻末）
 * @param view 画面の大きさ
 * @param flyYaw 場所を移る途中の左右の向き（ラジアン）。指定時は場面の間の中央寄せとプロフィールの向き補正を行わない
 * @returns カメラの姿勢
 * @example
 * ```ts
 * scrollPose(0, { width: 1280, height: 800, wide: true });
 * ```
 */
export function scrollPose(q: number, view: Viewport, flyYaw?: number): ScrollPose {
  const { width, height } = view;
  const portrait = width < height;
  const wide = !portrait && view.wide;
  const fov = portrait ? 68 : 55;
  if (q > LAST) {
    const end = { ...END, px: wide ? 0.14 : 0, py: wide ? 0 : 0.2, fov };
    const pose = between(scrollPose(LAST, view), end, smooth((q - LAST) / (3 - LAST)));
    return flyYaw === undefined ? pose : { ...pose, yaw: flyYaw };
  }
  let [px, py] = wide ? [0.2, 0] : [0, 0.21];
  let yaw = flyYaw ?? yawAt(q);
  const i = Math.min(2, Math.floor(q));
  const drift = present(DRIFT[i]);
  if (flyYaw === undefined && q - i > drift && q < 2) {
    const keep = 1 - 0.92 * Math.sin((Math.PI * (q - i - drift)) / (1 - drift)) ** 2;
    px *= keep;
    py *= keep;
  }
  if (!portrait) {
    const profile = 1 - smooth(q / 0.5);
    if (flyYaw === undefined) yaw -= 0.15 * profile;
    px += 0.075 * profile;
  }
  const [k, u] = segmentAt(TRACK, q);
  const [x, z] = pointOn(TRACK_POINTS, (k + u) / (TRACK.length - 1));
  return { x, y: EYE, z, yaw, pitch: 0, px, py, fov };
}

/** 門をくぐる道筋。終わりは、プロフィールのカメラの位置 */
const ENTER_POINTS: readonly Point[] = [
  [0, 9.5],
  [0, 5],
  [0, 1],
  [1.2, -2.4],
  present(TRACK_POINTS[0]),
];
/** 向きと画面のずらしを、プロフィールの値へ寄せ始める移動の進み具合 */
const ENTER_TURN = 0.45;
/** 本文の濃さが 0 から 1 になる長さ（ms） */
const CARDS_FADE_MS = 700;

/**
 * 色を差し始めてから t（ms）の、門をくぐるカメラの姿勢と淡彩の濃さを求める。
 * 移動の終わりでは、`scrollPose(0, view)` と同じ姿勢になる。
 * @param t 色を差し始めてからの時刻（ms）
 * @param view 画面の大きさ
 * @returns カメラの姿勢と、淡彩の濃さ `tint`（0〜1）
 * @example
 * ```ts
 * enterPose(0, { width: 1280, height: 800, wide: true });
 * ```
 */
export function enterPose(t: number, view: Viewport): ScrollPose & Readonly<{ tint: number }> {
  const { move, tint } = enterProgress(t);
  const to = scrollPose(0, view);
  const [x, z] = pointOn(ENTER_POINTS, move);
  const turn = smooth((move - ENTER_TURN) / (1 - ENTER_TURN));
  return {
    x,
    y: EYE,
    z,
    yaw: to.yaw * turn,
    pitch: to.pitch * turn,
    px: to.px * turn,
    py: to.py * turn,
    fov: mix(introFov(view.width, view.height), to.fov, move),
    tint,
  };
}

/** 色を差し始めてから t（ms）の、本文と余白の濃さ（0〜1） */
export function cardsAlpha(t: number): number {
  return smooth((t - INTRO.cards) / CARDS_FADE_MS);
}

/**
 * 本文のセクションの位置から、スクロールの位置と進み具合の対応を作る。
 * @param sections - プロフィール、経歴、ポートフォリオの順の、ページの上端からの位置と高さ
 * @param hasEnd - 巻末があるか。あるときは、ページの終わりで 3 になる
 * @example
 * ```ts
 * scrollMarks([{ top: 0, height: 800 }], 800, 800, false); // [[0, 0], [1, 0.05]]
 * ```
 */
export function scrollMarks(
  sections: readonly SectionBox[],
  pageHeight: number,
  viewportHeight: number,
  hasEnd: boolean,
): readonly Mark[] {
  const marks: Mark[] = sections.flatMap(({ top, height }, i): Mark[] => {
    const bottom = Math.max(top, top + height - viewportHeight);
    return [
      [top, i],
      [bottom + 1, i + present(DRIFT[i])],
    ];
  });
  if (hasEnd) {
    marks.push([Math.max(present(marks.at(-1))[0] + 1, pageHeight - viewportHeight), 3]);
  }
  return marks;
}

/** スクロールの位置から進み具合を求める。場面の間は、前後をなめらかにつなぐ */
export function progressAt(marks: readonly Mark[], scrollY: number): number {
  for (let i = 0; i < marks.length - 1; i++) {
    const [a, p] = present(marks[i]);
    const [b, q] = present(marks[i + 1]);
    if (scrollY > b) continue;
    const k = clamp01((scrollY - a) / (b - a));
    return mix(p, q, i % 2 ? smooth(k) : k);
  }
  return marks.at(-1)?.[1] ?? 0;
}

/**
 * 今の進み具合を目標へ寄せる。
 * @param dt - 前のコマからの秒数
 * @param still - アニメーションがオフ。途中を見せず、目標に最も近い場所の値にする
 */
export function followProgress(u: number, target: number, dt: number, still: boolean): number {
  if (still) return Math.round(target);
  return Math.abs(target - u) > 0.0006 ? u + (target - u) * (1 - Math.exp(-dt * 9)) : target;
}

const POSE_OFFSET_EPSILON = 0.0006;

const decayOffset = (value: number, factor: number): number =>
  Math.abs(value) > POSE_OFFSET_EPSILON ? value * factor : 0;

/**
 * 中断した瞬間のカメラの姿勢と、道筋の姿勢との差を求める。
 * @param fromPose 中断した瞬間の姿勢
 * @param basePose 同じ進み具合における道筋の姿勢
 * @returns 向きとずらしの差
 * @example
 * ```ts
 * const view = { width: 1280, height: 800, wide: true };
 * poseOffsetBetween(scrollPose(1, view, -0.9), scrollPose(1, view));
 * ```
 */
export function poseOffsetBetween(fromPose: ScrollPose, basePose: ScrollPose): PoseOffset {
  const yaw = fromPose.yaw - basePose.yaw;
  const px = fromPose.px - basePose.px;
  const py = fromPose.py - basePose.py;
  return Math.abs(yaw) <= POSE_OFFSET_EPSILON &&
    Math.abs(px) <= POSE_OFFSET_EPSILON &&
    Math.abs(py) <= POSE_OFFSET_EPSILON
    ? ZERO_POSE_OFFSET
    : { yaw, px, py };
}

/** 姿勢の差が残っているかを返す */
export function hasPoseOffset(offset: PoseOffset): boolean {
  return offset.yaw !== 0 || offset.px !== 0 || offset.py !== 0;
}

/**
 * 中断した姿勢の差を、進み具合の追従と同じ速さで 0 に近づける。
 * @param offset 今の姿勢の差
 * @param dt 前のコマからの秒数
 * @param still アニメーションがオフ。差をすぐに 0 にする
 * @returns 次のコマの姿勢の差
 * @example
 * ```ts
 * followPoseOffset({ yaw: 1, px: 0, py: 0 }, 0.016, false);
 * ```
 */
export function followPoseOffset(offset: PoseOffset, dt: number, still: boolean): PoseOffset {
  if (still || !hasPoseOffset(offset)) return ZERO_POSE_OFFSET;
  const factor = Math.exp(-dt * 9);
  const yaw = decayOffset(offset.yaw, factor);
  const px = decayOffset(offset.px, factor);
  const py = decayOffset(offset.py, factor);
  return yaw === 0 && px === 0 && py === 0 ? ZERO_POSE_OFFSET : { yaw, px, py };
}

/**
 * 道筋の姿勢に、中断した姿勢の差を加える。
 * @param pose 道筋の姿勢
 * @param offset 残っている姿勢の差
 * @returns 差を加えた姿勢
 * @example
 * ```ts
 * const view = { width: 1280, height: 800, wide: true };
 * applyPoseOffset(scrollPose(1, view), { yaw: 0.2, px: 0, py: 0 });
 * ```
 */
export function applyPoseOffset(pose: ScrollPose, offset: PoseOffset): ScrollPose {
  if (!hasPoseOffset(offset)) return pose;
  return {
    ...pose,
    yaw: pose.yaw + offset.yaw,
    px: pose.px + offset.px,
    py: pose.py + offset.py,
  };
}

/**
 * 場所を移る動きの長さ（900〜1100ms）と、始まりの姿勢・濃さ・霞を計画する。
 * @param from 移り始めの進み具合（0〜3）
 * @param to 目的の場所の進み具合（0、1、2）
 * @param fromPose 移り始めのカメラの姿勢
 * @param view 画面の大きさ
 * @param fromAlpha 移り始めの本文の濃さ（0〜1）。通常の移動は 1
 * @param fromVeil 移り始めの霞の濃さ（0〜1）。通常の移動は 0
 * @returns 移動の計画
 * @example
 * ```ts
 * const view = { width: 1280, height: 800, wide: true };
 * planFlight(0, 1, scrollPose(0, view), view);
 * ```
 */
export function planFlight(
  from: number,
  to: number,
  fromPose: ScrollPose,
  view: Viewport,
  fromAlpha = 1,
  fromVeil = 0,
): Flight {
  const baseFrom = scrollPose(from, view, fromPose.yaw);
  return {
    from,
    to,
    fromYaw: fromPose.yaw,
    fromPxOffset: fromPose.px - baseFrom.px,
    fromPyOffset: fromPose.py - baseFrom.py,
    fromAlpha: clamp01(fromAlpha),
    fromVeil: clamp01(fromVeil),
    ms: 900 + Math.min(200, 100 * Math.abs(to - from)),
  };
}

/**
 * 場所を移る途中の経過時間から、進み具合、向き、本文の濃さ、霞の濃さ、カメラの姿勢を求める。
 * @param flight `planFlight` が返した移動の計画
 * @param elapsed 移動を始めてからの経過時間（ms）
 * @param view 画面の大きさ
 * @returns その時点の移動状態と姿勢
 * @example
 * ```ts
 * const view = { width: 1280, height: 800, wide: true };
 * flightAt(planFlight(0, 1, scrollPose(0, view), view), 500, view);
 * ```
 */
export function flightAt(flight: Flight, elapsed: number, view: Viewport): FlightFrame {
  const k = clamp01(elapsed / flight.ms);
  const e = glide(k);
  const progress = mix(flight.from, flight.to, e);
  const toYaw = scrollPose(flight.to, view).yaw;
  const yaw = mix(flight.fromYaw, toYaw, e);
  const base = scrollPose(progress, view, yaw);
  const pose: ScrollPose = {
    ...base,
    px: base.px + flight.fromPxOffset * (1 - e),
    py: base.py + flight.fromPyOffset * (1 - e),
  };
  const baseVeil =
    k >= 1 ? 0 : Math.sin(Math.PI * k) * 0.5 * Math.min(1, Math.abs(flight.to - flight.from));
  const veil = k >= 1 ? 0 : Math.max(baseVeil, flight.fromVeil * (1 - smooth(k)));
  return {
    done: k >= 1,
    swapped: k >= 0.12,
    progress,
    yaw,
    alpha: k < 0.12 ? flight.fromAlpha * (1 - k / 0.12) : clamp01((k - 0.42) / 0.3),
    veil,
    pose,
  };
}
