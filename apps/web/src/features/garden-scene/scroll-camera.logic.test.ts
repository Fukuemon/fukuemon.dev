import { describe, expect, it } from "vitest";
import { followProgress, progressAt, scrollMarks, scrollPose } from "./scroll-camera.logic";

const WIDE = { width: 1280, height: 800, wide: true };
const NARROW = { width: 375, height: 812, wide: false };
const LOW = { width: 900, height: 400, wide: false };

// 新しい庭の配置。セクションの間は画面の高さの 62%、巻末の前は 30% で、巻末の高さは画面の高さである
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
