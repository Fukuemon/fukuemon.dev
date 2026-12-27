import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateRockMeshData, generateTubeMeshData, type Point3 } from "./ink-geometry.logic";

const sha256 = (data: string | Float32Array) => createHash("sha256").update(data).digest("hex");

describe("generateRockMeshData の細分化ごとの固定値", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    { detail: 3, hash: "93a6c98fd394308f820eaf5e2c36af0d4861127c355ee3e63d1617e69112bb77" },
    { detail: 5, hash: "132c59de99f6db4004efa64d725a02fd08937d0c20f6847ddea9aad4ec6e9986" },
  ])("細分化 $detail の indices が固定した値と一致する", ({ detail, hash }) => {
    const rock = generateRockMeshData(1, [1, 1, 1], { detail, cuts: 0 });
    expect(sha256(rock.indices.join(","))).toBe(hash);
  });

  // constraint: Math.sin の末尾の桁は実行環境で同じとは限らないので、sin を 0 にして正規化した頂点だけを固定する
  it.each([
    { detail: 3, hash: "d10d01a81e12b054500cecc7bc53c1a75f9ea84ebdb493583055dfaf728884db" },
    { detail: 5, hash: "abb857e8a63dd4840dd2859a75671c268a1df5f85fe7f56a4a4ff795ed9c0cfe" },
  ])("細分化 $detail の正規化した頂点が固定した値と一致する", ({ detail, hash }) => {
    vi.spyOn(Math, "sin").mockReturnValue(0);
    const rock = generateRockMeshData(1, [1, 1, 1], { detail, cuts: 0 });
    expect(sha256(rock.positions)).toBe(hash);
  });

  it.each([3, 5])("細分化 %i の 2 個目の石を作っても、1 個目の結果が変わらない", (detail) => {
    const first = generateRockMeshData(4, [0.8, 0.6, 0.5], { detail });
    const snapshot = { positions: first.positions.slice(), indices: [...first.indices] };
    generateRockMeshData(9, [1.2, 0.5, 0.9], { detail });
    expect({ positions: first.positions, indices: first.indices }).toStrictEqual(snapshot);
  });
});

describe("generateRockMeshData", () => {
  it("同じシードからは同じ頂点配列とインデックス配列を生成する", () => {
    const first = generateRockMeshData(42, [0.8, 0.6, 0.5], { detail: 2, cuts: 8 });
    const second = generateRockMeshData(42, [0.8, 0.6, 0.5], { detail: 2, cuts: 8 });
    expect(first.positions).toStrictEqual(second.positions);
    expect(first.indices).toStrictEqual(second.indices);
  });

  it("固定シードに対する代表頂点の座標が一致し、乱数呼び出し順の変化を検知できる", () => {
    const rock = generateRockMeshData(42, [0.8, 0.6, 0.5], { detail: 2, cuts: 8 });
    const expected: readonly (readonly [number, readonly [number, number, number]])[] = [
      [0, [-0.539904, 0.39297, 0.093266]],
      [30, [-0.769486, 0, 0.099077]],
      [91, [0.723643, 0.216579, 0]],
    ];
    for (const [index, [ex, ey, ez]] of expected) {
      expect(rock.positions[index * 3]).toBeCloseTo(ex, 5);
      expect(rock.positions[index * 3 + 1]).toBeCloseTo(ey, 5);
      expect(rock.positions[index * 3 + 2]).toBeCloseTo(ez, 5);
    }
  });

  it("別のシードからは異なる頂点配列を生成する", () => {
    const a = generateRockMeshData(4, [0.8, 0.6, 0.5], { detail: 2, cuts: 8 });
    const b = generateRockMeshData(9, [0.8, 0.6, 0.5], { detail: 2, cuts: 8 });
    expect(a.positions).not.toStrictEqual(b.positions);
  });

  it("既定オプションで有限な頂点と範囲内のインデックスを返す", () => {
    const rock = generateRockMeshData(7, [1.2, 0.5, 0.9]);
    const vertexCount = rock.positions.length / 3;
    expect(vertexCount).toBeGreaterThan(100);
    expect(rock.indices.length % 3).toBe(0);
    expect(rock.positions.every((v) => Number.isFinite(v))).toBe(true);
    expect(rock.indices.every((idx) => idx >= 0 && idx < vertexCount)).toBe(true);
  });

  it("軸ごとの倍率に応じて頂点の広がりが変わる", () => {
    const small = generateRockMeshData(5, [0.5, 0.5, 0.5], { detail: 2, cuts: 6 });
    const wide = generateRockMeshData(5, [2.0, 0.5, 0.5], { detail: 2, cuts: 6 });
    let maxSmallX = 0;
    let maxWideX = 0;
    for (let i = 0; i < small.positions.length; i += 3) {
      maxSmallX = Math.max(maxSmallX, Math.abs(small.positions[i] ?? 0));
      maxWideX = Math.max(maxWideX, Math.abs(wide.positions[i] ?? 0));
    }
    expect(maxWideX).toBeCloseTo(maxSmallX * 4, 4);
  });
});

describe("generateTubeMeshData", () => {
  const trunk: readonly Point3[] = [
    [0, 0, 0],
    [0.12, 0.8, 0],
    [-0.1, 1.6, 0.08],
    [0.35, 2.4, -0.05],
  ];

  it("同じシードからは同じ頂点・UV・インデックス配列を生成する", () => {
    const first = generateTubeMeshData(trunk, 0.16, 0.05, {
      segments: 12,
      radialSegments: 6,
      seed: 11,
    });
    const second = generateTubeMeshData(trunk, 0.16, 0.05, {
      segments: 12,
      radialSegments: 6,
      seed: 11,
    });
    expect(first.positions).toStrictEqual(second.positions);
    expect(first.uvs).toStrictEqual(second.uvs);
    expect(first.indices).toStrictEqual(second.indices);
  });

  it("固定シードに対する代表頂点の座標が一致し、乱数呼び出し順の変化を検知できる", () => {
    const tube = generateTubeMeshData(trunk, 0.16, 0.05, {
      segments: 12,
      radialSegments: 6,
      seed: 11,
    });
    const expected: readonly (readonly [number, readonly [number, number, number]])[] = [
      [0, [0.224751, -0.033727, 0]],
      [36, [0.0867, 1.24348, 0.047329]],
      [77, [0.369992, 2.381345, -0.095568]],
    ];
    for (const [index, [ex, ey, ez]] of expected) {
      expect(tube.positions[index * 3]).toBeCloseTo(ex, 5);
      expect(tube.positions[index * 3 + 1]).toBeCloseTo(ey, 5);
      expect(tube.positions[index * 3 + 2]).toBeCloseTo(ez, 5);
    }
  });

  it("別のシードからは異なる頂点配列を生成する", () => {
    const a = generateTubeMeshData(trunk, 0.16, 0.05, {
      segments: 12,
      radialSegments: 6,
      seed: 1,
    });
    const b = generateTubeMeshData(trunk, 0.16, 0.05, {
      segments: 12,
      radialSegments: 6,
      seed: 99,
    });
    expect(a.positions).not.toStrictEqual(b.positions);
  });

  it("分割数どおりの頂点数・UV 数・インデックス数を生成し、先へ向かって細くなる", () => {
    const segments = 10;
    const radialSegments = 6;
    const tube = generateTubeMeshData(trunk, 0.2, 0.04, { segments, radialSegments });
    const vertexCount = (segments + 1) * radialSegments;
    expect(tube.positions.length).toBe(vertexCount * 3);
    expect(tube.uvs.length).toBe(vertexCount * 2);
    expect(tube.indices.length).toBe(segments * radialSegments * 6);
    expect(tube.positions.every((v) => Number.isFinite(v))).toBe(true);

    const startCenter = tube.curve.getPoint(0);
    const endCenter = tube.curve.getPoint(1);
    const ringRadius = (ringIndex: number, center: { x: number; y: number; z: number }) => {
      const base = ringIndex * radialSegments * 3;
      const dx = (tube.positions[base] ?? 0) - center.x;
      const dy = (tube.positions[base + 1] ?? 0) - center.y;
      const dz = (tube.positions[base + 2] ?? 0) - center.z;
      return Math.hypot(dx, dy, dz);
    };
    expect(ringRadius(0, startCenter)).toBeGreaterThan(ringRadius(segments, endCenter));
  });

  it("既定オプションおよび Z 軸に沿う直線でも NaN を出さずに生成する", () => {
    const alongZ: readonly Point3[] = [
      [0, 0, 0],
      [0, 0, 1],
      [0, 0, 2],
    ];
    const tube = generateTubeMeshData(alongZ, 0.1, 0.05);
    expect(tube.positions.every((v) => Number.isFinite(v))).toBe(true);
    expect(tube.indices.length).toBe(22 * 8 * 6);
  });
});
