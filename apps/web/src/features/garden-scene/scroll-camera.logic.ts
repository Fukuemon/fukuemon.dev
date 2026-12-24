// 本文のスクロールから、新しい庭のカメラの姿勢を求める。進み具合は 0 がプロフィール、1 が経歴、2 がポートフォリオ、3 が巻末である

import { present } from "../../shared/lib/present.logic";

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

type Viewport = Readonly<{ width: number; height: number }>;
type SectionBox = Readonly<{ top: number; height: number }>;
type Mark = readonly [scrollY: number, progress: number];
type Point = readonly [x: number, z: number];

// カメラの道筋の [進み具合, x, z]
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
// 左右の向きの [進み具合, ラジアン]
const YAWS: readonly (readonly [number, number])[] = [
  [0, -0.815],
  [0.06, -0.8],
  [1, 0.714],
  [1.06, 0.7],
  [2, -0.938],
  [2.35, -1.1],
];
// 各セクションを読み終えるまでに進む量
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
 */
export function scrollPose(q: number, view: Viewport): ScrollPose {
  const { width, height } = view;
  const portrait = width < height;
  const wide = !portrait && width >= 768 && height >= 480;
  const fov = portrait ? 68 : 55;
  if (q > LAST) {
    const end = { ...END, px: wide ? 0.14 : 0, py: wide ? 0 : 0.2, fov };
    return between(scrollPose(LAST, view), end, smooth((q - LAST) / (3 - LAST)));
  }
  let [px, py] = wide ? [0.2, 0] : [0, 0.21];
  let yaw = yawAt(q);
  const i = Math.min(2, Math.floor(q));
  const drift = present(DRIFT[i]);
  if (q - i > drift && q < 2) {
    const keep = 1 - 0.92 * Math.sin((Math.PI * (q - i - drift)) / (1 - drift)) ** 2;
    px *= keep;
    py *= keep;
  }
  if (!portrait) {
    const profile = 1 - smooth(q / 0.5);
    yaw -= 0.15 * profile;
    px += 0.075 * profile;
  }
  const [k, u] = segmentAt(TRACK, q);
  const [x, z] = pointOn(TRACK_POINTS, (k + u) / (TRACK.length - 1));
  return { x, y: EYE, z, yaw, pitch: 0, px, py, fov };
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
