import { describe, expect, it } from "vitest";
import { present } from "../../../shared/lib/present.logic";
import { createStrokeBuilder } from "./ink-strokes.logic";
import { INK_SEASON_PALETTES, parseHexRgb } from "./scene-colors.logic";

describe("createStrokeBuilder", () => {
  it("同じシードで同じ順に線を追加すると同じ頂点バッファを生成する", () => {
    const build = () =>
      createStrokeBuilder(7)
        .add(
          [
            [0, 0, 0],
            [0.5, 0.8, 0.1],
            [1.2, 1.5, 0],
          ],
          { width: 0.08, wobble: 0.02 },
        )
        .ring(0, 0.02, 0, 1.2, 0.8)
        .build();

    expect(build()).toStrictEqual(build());
  });

  it("固定シードに対する代表頂点と太さ・シード値が一致し、乱数呼び出し順の変化を検知できる", () => {
    const data = createStrokeBuilder(7)
      .add(
        [
          [0, 0, 0],
          [0.5, 0.8, 0.1],
          [1.2, 1.5, 0],
        ],
        { width: 0.08, wobble: 0.02 },
      )
      .ring(0, 0.02, 0, 1.2, 0.8)
      .build();

    const expected: readonly (readonly [
      number,
      readonly [number, number, number],
      number,
      number,
    ])[] = [
      [0, [0.007265, 0.013537, 0], 0.012108, 0.011705],
      [10, [0.359478, 0.617443, 0.090257], 0.033239, 0.011705],
      [40, [0.839662, 0.02, 0.569117], 0.023231, 0.29633],
      [107, [1.13503, 0.02, -0.262222], 0.004229, 0.29633],
    ];
    for (const [index, [ex, ey, ez], halfWidth, strokeSeed] of expected) {
      expect(data.positions[index * 3]).toBeCloseTo(ex, 5);
      expect(data.positions[index * 3 + 1]).toBeCloseTo(ey, 5);
      expect(data.positions[index * 3 + 2]).toBeCloseTo(ez, 5);
      expect(data.sizes[index * 4 + 1]).toBeCloseTo(halfWidth, 5);
      expect(data.brushes[index * 4 + 3]).toBeCloseTo(strokeSeed, 5);
    }
  });

  it("別のシードでは異なる太さゆらぎと輪の頂点を生成する", () => {
    const a = createStrokeBuilder(3)
      .add(
        [
          [0, 0, 0],
          [1, 1, 0],
        ],
        { wobble: 0.03 },
      )
      .ring(0, 0, 0, 1, 1)
      .build();
    const b = createStrokeBuilder(99)
      .add(
        [
          [0, 0, 0],
          [1, 1, 0],
        ],
        { wobble: 0.03 },
      )
      .ring(0, 0, 0, 1, 1)
      .build();

    expect(a.positions).not.toStrictEqual(b.positions);
    expect(a.sizes).not.toStrictEqual(b.sizes);
    expect(a.brushes).not.toStrictEqual(b.brushes);
  });

  it("2 点未満の入力は無視し、2 点の直線と 3 点以上の曲線・色・flat を正しく格納する", () => {
    const empty = createStrokeBuilder()
      .add([[0, 0, 0]])
      .build();
    expect(empty.positions.length).toBe(0);
    expect(empty.indices.length).toBe(0);

    const sampleColor = present(INK_SEASON_PALETTES.spring.leaf[0]);
    const colored = createStrokeBuilder(1)
      .add(
        [
          [0, 0, 0],
          [2, 0, 0],
        ],
        { segments: 4, flat: true, wobble: 0.05, color: sampleColor },
      )
      .build();

    const [expectedR, expectedG, expectedB] = parseHexRgb(sampleColor);
    expect(colored.positions.length).toBe((4 + 1) * 2 * 3);
    expect(colored.indices.length).toBe(4 * 6);
    expect(colored.brushes[2]).toBe(1);
    expect(colored.colors[0]).toBeCloseTo(expectedR, 5);
    expect(colored.colors[1]).toBeCloseTo(expectedG, 5);
    expect(colored.colors[2]).toBeCloseTo(expectedB, 5);
  });

  it("ring は地面に寝かせた帯（flat = 1）を既定で生成し、閉じた曲線も扱える", () => {
    const data = createStrokeBuilder(5)
      .ring(1, 0.05, -2, 0.8, 0.6, { ringPoints: 8, startAngle: 0, sweepAngle: Math.PI, jitter: 0 })
      .add(
        [
          [0, 0, 0],
          [1, 0, 0],
          [0.5, 1, 0],
        ],
        { closed: true, segments: 6 },
      )
      .build();

    expect(data.positions.length).toBeGreaterThan(0);
    expect(data.brushes[2]).toBe(1);
    expect(data.positions.every((v) => Number.isFinite(v))).toBe(true);
  });
});
