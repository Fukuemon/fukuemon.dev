import { describe, expect, it } from "vitest";
import { INTRO } from "../../domain/intro-timing";
import { introFov } from "./garden-camera.logic";
import {
  ZERO_POSE_OFFSET,
  applyPoseOffset,
  cardsAlpha,
  enterPose,
  flightAt,
  followPoseOffset,
  followProgress,
  hasPoseOffset,
  planFlight,
  poseOffsetBetween,
  progressAt,
  scrollMarks,
  scrollPose,
  type ScrollPose,
} from "./scroll-camera.logic";
import { present } from "../../shared/lib/present.logic";

const WIDE = { width: 1280, height: 800, wide: true };
const NARROW = { width: 375, height: 812, wide: false };
const LOW = { width: 900, height: 400, wide: false };

const SECTIONS = [
  { top: 40, height: 800 },
  { top: 1336, height: 1200 },
  { top: 3032, height: 2000 },
];
const PAGE = 6072;
const marks = scrollMarks(SECTIONS, PAGE, 800, true);

/** 範囲を等間隔に区切った値 */
const steps = (from: number, to: number, count: number): number[] =>
  Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);

describe("scrollMarks と progressAt", () => {
  it("各セクションの先頭で 0、1、2 になり、ページの終わりで 3 になる", () => {
    expect(
      [...SECTIONS.map(({ top }) => top), PAGE - 800].map((y) => progressAt(marks, y)),
    ).toStrictEqual([0, 1, 2, 3]);
  });

  it.each([
    [
      "どのセクションも画面の高さ",
      800,
      [
        { top: 40, height: 800 },
        { top: 1336, height: 800 },
        { top: 2632, height: 800 },
      ],
      4472,
    ],
    [
      "作品が 0 件",
      800,
      [
        { top: 40, height: 800 },
        { top: 1336, height: 1200 },
        { top: 3032, height: 800 },
      ],
      4872,
    ],
    [
      "作品が 10 件",
      800,
      [
        { top: 40, height: 800 },
        { top: 1336, height: 1200 },
        { top: 3032, height: 6000 },
      ],
      10072,
    ],
    [
      "高さが 480px 未満の画面",
      400,
      [
        { top: 40, height: 500 },
        { top: 644, height: 900 },
        { top: 1648, height: 1400 },
      ],
      3528,
    ],
  ])(
    "%sでも、ページの終わりまで進み具合は減らず、終わりで 3 になる",
    (_name, viewportHeight, sections, page) => {
      const own = scrollMarks(sections, page, viewportHeight, true);
      const values = steps(0, page - viewportHeight, 2000).map((y) => progressAt(own, y));
      expect(values.every((value, i) => i === 0 || value >= (values[i - 1] ?? 0))).toBe(true);
      expect(values.at(-1)).toBe(3);
    },
  );

  it("巻末が無いページは、ポートフォリオで終わる", () => {
    const page = 5032;
    expect(progressAt(scrollMarks(SECTIONS, page, 800, false), page - 800)).toBeCloseTo(2.35);
  });
});

describe("scrollPose", () => {
  it.each([WIDE, NARROW])(
    "0 から 3 まで細かく進めても、位置と向きが急に変わらない（幅 $width）",
    (view) => {
      const poses = steps(0, 3, 3000).map((q) => scrollPose(q, view));
      const jumps = poses.slice(1).map((pose, i) => {
        const before = poses[i] ?? pose;
        return Math.max(
          ...(["x", "y", "z", "yaw", "pitch", "px", "py"] as const).map((key) =>
            Math.abs(pose[key] - before[key]),
          ),
        );
      });
      expect(Math.max(...jumps)).toBeLessThan(0.05);
    },
  );

  it.each([
    [WIDE, "px", 0.5],
    [WIDE, "px", 1.5],
    [NARROW, "py", 0.5],
    [NARROW, "py", 1.5],
  ] as const)(
    "場面の間では、画面の中央からのずらしが小さくなる（%o の %s、%f）",
    (view, key, q) => {
      expect(scrollPose(q, view)[key]).toBeLessThan(scrollPose(Math.round(q - 0.5), view)[key] / 4);
    },
  );

  it("広い画面のプロフィールではカメラが右へ向き、縦長の画面では向かない", () => {
    expect(scrollPose(0, WIDE).yaw).toBeCloseTo(-0.965);
    expect(scrollPose(0, NARROW).yaw).toBeCloseTo(-0.815);
  });

  it.each([
    [WIDE, { px: 0.14, py: 0, fov: 55 }],
    [NARROW, { px: 0, py: 0.2, fov: 68 }],
    [LOW, { px: 0, py: 0.2, fov: 55 }],
  ])("巻末では、池を見下ろす位置と向きになる（%o）", (view, framing) => {
    const pose = scrollPose(3, view);
    const expected = { x: -0.6, y: 5.4, z: -20.4, yaw: -0.7, pitch: -0.25, ...framing };
    for (const key of ["x", "y", "z", "yaw", "pitch", "px", "py", "fov"] as const) {
      expect(pose[key]).toBeCloseTo(expected[key]);
    }
  });
});

describe("followProgress", () => {
  it.each([
    [0.4, 0],
    [0.6, 1],
    [2.7, 3],
  ])("アニメーションがオフのときは、近い場所の値にする（目標 %f）", (target, expected) => {
    expect(followProgress(0, target, 0.016, true)).toBe(expected);
  });

  it("アニメーションがオンのときは、目標へ少しずつ寄せ、近づいたら目標にする", () => {
    const next = followProgress(0, 1, 0.016, false);
    expect(next).toBeGreaterThan(0);
    expect(next).toBeLessThan(1);
    expect(followProgress(0.9999, 1, 0.016, false)).toBe(1);
  });
});

describe("planFlight と flightAt", () => {
  it("距離に応じて移動の長さが 900〜1100ms になる", () => {
    expect(
      [0.5, 1, 2, 3].map((to) => planFlight(0, to, scrollPose(0, WIDE), WIDE).ms),
    ).toStrictEqual([950, 1000, 1100, 1100]);
  });

  it.each([
    [WIDE, 0, 1],
    [WIDE, 0, 2],
    [WIDE, 0.5, 2],
    [WIDE, 3, 0],
    [WIDE, 3, 1],
    [WIDE, 3, 2],
    [NARROW, 0, 2],
    [NARROW, 3, 0],
  ] as const)(
    "始まりと終わりが押す前と後の姿勢に一致し、途中で急に変わらない（%o、%f -> %f）",
    (view, from, to) => {
      const startPose = scrollPose(from, view);
      const endPose = scrollPose(to, view);
      const flight = planFlight(from, to, startPose, view);
      const frames = steps(0, flight.ms, 1000).map((t) => flightAt(flight, t, view));
      const first = frames[0];
      const last = frames.at(-1);
      const keys = ["x", "y", "z", "yaw", "pitch", "px", "py", "fov"] as const;
      const jumps = frames.slice(1).map((frame, i) => {
        const before = frames[i] ?? frame;
        return Math.max(...keys.map((key) => Math.abs(frame.pose[key] - before.pose[key])));
      });
      expect({
        startMatch: keys.every((key) => Math.abs((first?.pose[key] ?? 0) - startPose[key]) < 1e-6),
        endMatch: keys.every((key) => Math.abs((last?.pose[key] ?? 0) - endPose[key]) < 1e-6),
        maxJump: Math.max(...jumps) < 0.1,
      }).toStrictEqual({ startMatch: true, endMatch: true, maxJump: true });
    },
  );

  it("本文はいったん消えて霞が重なり、移り終えると元に戻る", () => {
    const flight = planFlight(3, 0, scrollPose(3, WIDE), WIDE);
    const sample = (ratio: number) => flightAt(flight, flight.ms * ratio, WIDE);
    expect({
      start: [sample(0).swapped, sample(0).alpha, sample(0).veil, sample(0).done],
      swap: [sample(0.12).swapped, sample(0.12).alpha],
      mid: [sample(0.5).veil > 0.45, sample(0.5).alpha > 0 && sample(0.5).alpha < 1],
      end: [sample(1).done, sample(1).alpha, sample(1).veil],
    }).toStrictEqual({
      start: [false, 1, 0, false],
      swap: [true, 0],
      mid: [true, true],
      end: [true, 1, 0],
    });
  });

  it("移り始めの本文の濃さと霞を引き継ぎ、1 や 0 へ跳ねずに移動を終える", () => {
    const flight = planFlight(0.4, 2, scrollPose(0.4, WIDE), WIDE, 0.5, 0.45);
    const sample = (ratio: number) => flightAt(flight, flight.ms * ratio, WIDE);
    expect({
      startAlpha: sample(0).alpha,
      midFadeAlpha: sample(0.06).alpha,
      swapAlpha: sample(0.12).alpha,
      startVeil: sample(0).veil,
      earlyVeilKept: sample(0.1).veil > 0.4,
      end: [sample(1).alpha, sample(1).veil],
    }).toStrictEqual({
      startAlpha: 0.5,
      midFadeAlpha: 0.25,
      swapAlpha: 0,
      startVeil: 0.45,
      earlyVeilKept: true,
      end: [1, 0],
    });
  });

  it("本文が完全に消えている間に別の場所へ移り始めても、濃さが 0 のまま続く", () => {
    const flight = planFlight(0.2, 2, scrollPose(0.2, WIDE), WIDE, 0, 0.35);
    expect([
      flightAt(flight, 0, WIDE).alpha,
      flightAt(flight, flight.ms * 0.06, WIDE).alpha,
      flightAt(flight, flight.ms * 0.12, WIDE).alpha,
    ]).toStrictEqual([0, 0, 0]);
  });
});

describe("poseOffsetBetween と followPoseOffset", () => {
  it("中断した瞬間の姿勢との差を求め、加えると元の姿勢に戻る", () => {
    const base = scrollPose(1, WIDE);
    const interrupted = { ...base, yaw: base.yaw - 1.5, px: base.px + 0.12, py: base.py - 0.05 };
    const offset = poseOffsetBetween(interrupted, base);
    const restored = applyPoseOffset(base, offset);
    expect({
      has: hasPoseOffset(offset),
      yaw: Math.abs(restored.yaw - interrupted.yaw) < 1e-9,
      px: Math.abs(restored.px - interrupted.px) < 1e-9,
      py: Math.abs(restored.py - interrupted.py) < 1e-9,
      sameZero: poseOffsetBetween(base, base),
      unchanged: applyPoseOffset(base, ZERO_POSE_OFFSET),
    }).toStrictEqual({
      has: true,
      yaw: true,
      px: true,
      py: true,
      sameZero: ZERO_POSE_OFFSET,
      unchanged: base,
    });
  });

  it("進み具合の追従と同じ速さで差が減り、十分小さくなると 0 に収束する", () => {
    const start = { yaw: 1.5, px: -0.1, py: 0.08 };
    const step1 = followPoseOffset(start, 0.016, false);
    const expectedFactor = Math.exp(-0.016 * 9);
    let current = start;
    for (let i = 0; i < 60; i++) current = followPoseOffset(current, 0.05, false);
    expect({
      yawMatch: Math.abs(step1.yaw - start.yaw * expectedFactor) < 1e-9,
      pxMatch: Math.abs(step1.px - start.px * expectedFactor) < 1e-9,
      pyMatch: Math.abs(step1.py - start.py * expectedFactor) < 1e-9,
      converged: current,
      convergedHas: hasPoseOffset(current),
      stillClears: followPoseOffset(start, 0.016, true),
      zeroStaysZero: followPoseOffset(ZERO_POSE_OFFSET, 0.016, false),
    }).toStrictEqual({
      yawMatch: true,
      pxMatch: true,
      pyMatch: true,
      converged: ZERO_POSE_OFFSET,
      convergedHas: false,
      stillClears: ZERO_POSE_OFFSET,
      zeroStaysZero: ZERO_POSE_OFFSET,
    });
  });
});

/** 浮動小数の誤差と -0 を丸めた値 */
const rounded = (pose: Readonly<Record<string, number>>) =>
  Object.fromEntries(Object.entries(pose).map(([k, v]) => [k, Math.round(v * 1e6) / 1e6 + 0]));

const MOVE_END = INTRO.move0 + INTRO.move;

describe.each([
  ["横長", WIDE],
  ["縦長", NARROW],
])("enterPose（%s の画面）", (_name, view) => {
  it("色を差し始める時刻では、墨の絵と同じ画角の最初のカメラで、淡彩を差さない", () => {
    expect(rounded(enterPose(0, view))).toStrictEqual(
      rounded({
        x: 0,
        y: 1.55,
        z: 9.5,
        yaw: 0,
        pitch: 0,
        px: 0,
        py: 0,
        fov: introFov(view.width, view.height),
        tint: 0,
      }),
    );
  });

  it("移動の終わりで、プロフィールのカメラになる", () => {
    expect(rounded(enterPose(MOVE_END, view))).toStrictEqual(
      rounded({ ...scrollPose(0, view), tint: 1 }),
    );
  });

  it("1 コマの間に、位置、向き、ずらし、画角が跳ばない", () => {
    const poses = steps(0, MOVE_END, Math.ceil(MOVE_END / 16)).map((t) => enterPose(t, view));
    const largest = (value: (a: ScrollPose, b: ScrollPose) => number): number =>
      Math.max(...poses.slice(1).map((pose, i) => value(present(poses[i]), pose)));
    expect({
      position: largest((a, b) => Math.hypot(b.x - a.x, b.z - a.z)) < 0.3,
      yaw: largest((a, b) => Math.abs(b.yaw - a.yaw)) < 0.04,
      shift: largest((a, b) => Math.hypot(b.px - a.px, b.py - a.py)) < 0.01,
      fov: largest((a, b) => Math.abs(b.fov - a.fov)) < 0.7,
    }).toStrictEqual({ position: true, yaw: true, shift: true, fov: true });
  });
});

describe("cardsAlpha", () => {
  it("文を出す時刻で 0 になり、700ms 後に 1 になる", () => {
    expect([cardsAlpha(INTRO.cards), cardsAlpha(INTRO.cards + 700)]).toStrictEqual([0, 1]);
  });
});
