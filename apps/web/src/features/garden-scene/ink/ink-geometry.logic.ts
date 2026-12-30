import { CatmullRomCurve3, IcosahedronGeometry, Vector3 } from "three";
import { rng } from "../../../shared/lib/rng";

/** 全周のラジアン（2π） */
export const TAU = Math.PI * 2;

/** 3 次元空間の座標（m） */
export type Point3 = readonly [number, number, number];

/** 石の形状生成オプション */
export type RockOptions = Readonly<{
  /** 正二十面体の細分化レベル（既定は 5） */
  detail?: number;
  /** 球を削る平面の数（既定は 9） */
  cuts?: number;
}>;

/** 石の頂点とインデックスの純粋データ */
export type RockMeshData = Readonly<{
  positions: Float32Array;
  indices: readonly number[];
}>;

/** 先の細る管の形状生成オプション */
export type TubeOptions = Readonly<{
  /** 曲線に沿った分割数（既定は 22） */
  segments?: number;
  /** 断面の分割数（既定は 8） */
  radialSegments?: number;
  /** 節のうねりを決める乱数シード（既定は 1） */
  seed?: number;
}>;

/** 先の細る管の頂点・UV・インデックス・中心曲線の純粋データ */
export type TubeMeshData = Readonly<{
  positions: Float32Array;
  uvs: Float32Array;
  indices: readonly number[];
  curve: CatmullRomCurve3;
}>;

type CutPlane = Readonly<{ normal: Vector3; distance: number }>;

/** 削る前の石。重複を除いて正規化した頂点の xyz と、三角形のインデックス */
type RockBase = Readonly<{ directions: Float64Array; indices: readonly number[] }>;

/** 頂点のまとめ方は細分化の回数だけで決まるので、回数ごとに 1 回だけ計算する */
const rockBases = new Map<number, RockBase>();

function buildRockBase(detail: number): RockBase {
  const baseGeo = new IcosahedronGeometry(1, detail);
  const basePositions = baseGeo.getAttribute("position");
  const vertex = new Vector3();
  const directions: number[] = [];
  const vertexIndexByKey = new Map<string, number>();
  const indices: number[] = [];
  for (let i = 0; i < basePositions.count; i++) {
    vertex.fromBufferAttribute(basePositions, i).normalize();
    const key = `${vertex.x.toFixed(4)},${vertex.y.toFixed(4)},${vertex.z.toFixed(4)}`;
    let index = vertexIndexByKey.get(key);
    if (index === undefined) {
      index = directions.length / 3;
      vertexIndexByKey.set(key, index);
      directions.push(vertex.x, vertex.y, vertex.z);
    }
    indices.push(index);
  }
  baseGeo.dispose();
  // constraint: Float32Array では正規化した値が丸められ、石の頂点が変わる
  return { directions: new Float64Array(directions), indices };
}

function rockBase(detail: number): RockBase {
  const cached = rockBases.get(detail);
  if (cached) return cached;
  const base = buildRockBase(detail);
  rockBases.set(detail, base);
  return base;
}

/**
 * 球を複数の平面で削って細かく崩した石の頂点配列とインデックスを生成する。
 * 同じシードと引数からは常に同じ頂点配列を返す。
 * @param seed 乱数シード
 * @param scale `[sx, sy, sz]` の各軸の半径倍率（m）
 * @param options 細分化レベルと削り面の数
 * @returns 頂点座標配列と三角形インデックス配列
 * @example
 * ```ts
 * const rock = generateRockMeshData(4, [0.54, 0.4, 0.42]);
 * ```
 */
export function generateRockMeshData(
  seed: number,
  scale: Point3,
  options: RockOptions = {},
): RockMeshData {
  const detail = options.detail ?? 5;
  const cuts = options.cuts ?? 9;
  const [sx, sy, sz] = scale;
  const rand = rng(seed);
  const { directions, indices } = rockBase(detail);
  const vertex = new Vector3();

  const planes: readonly CutPlane[] = Array.from({ length: cuts }, () => ({
    normal: new Vector3(rand() * 2 - 1, rand() * 1.5 - 0.45, rand() * 2 - 1).normalize(),
    distance: 0.6 + rand() * 0.26,
  }));
  const phaseX = rand() * 9;
  const phaseY = rand() * 9;
  const phaseZ = rand() * 9;

  const positions = new Float32Array(directions.length);

  for (let i = 0; i < directions.length; i += 3) {
    vertex.fromArray(directions, i);
    let radius = 1;
    for (const plane of planes) {
      const projection = vertex.dot(plane.normal);
      if (projection > 0.01) {
        const limit = plane.distance / projection;
        if (limit < radius) radius = radius * 0.12 + limit * 0.88;
      }
    }
    radius *=
      1 +
      0.035 * Math.sin(vertex.x * 7 + phaseX) * Math.sin(vertex.y * 9 + phaseY) +
      0.02 * Math.sin(vertex.z * 17 + phaseZ + vertex.y * 11);
    const taper = 1 - 0.12 * vertex.y;
    positions[i] = vertex.x * radius * sx * taper;
    positions[i + 1] = vertex.y * radius * sy;
    positions[i + 2] = vertex.z * radius * sz * taper;
  }

  return { positions, indices };
}

/**
 * 制御点の列に沿い、根元がわずかに広がって先へ細る管の頂点・UV・インデックスを生成する。
 * 同じシードと引数からは常に同じ頂点配列を返す。
 * @param points 中心曲線を通る制御点の列（m）
 * @param startRadius 始点の半径（m）
 * @param endRadius 終点の半径（m）
 * @param options 分割数と乱数シード
 * @returns 頂点・UV・インデックスと中心の `CatmullRomCurve3`
 * @example
 * ```ts
 * const tube = generateTubeMeshData([[0, 0, 0], [0.2, 1.2, 0], [0.6, 2.4, 0]], 0.15, 0.05);
 * ```
 */
export function generateTubeMeshData(
  points: readonly Point3[],
  startRadius: number,
  endRadius: number,
  options: TubeOptions = {},
): TubeMeshData {
  const segments = options.segments ?? 22;
  const radialSegments = options.radialSegments ?? 8;
  const seed = options.seed ?? 1;
  const rand = rng(seed);
  const curve = new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)));

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const refAxis = new Vector3(0, 0, 1);
  const altAxis = new Vector3(1, 0, 0);
  const axisA = new Vector3();
  const axisB = new Vector3();
  const phase = rand() * 9;

  for (let k = 0; k <= segments; k++) {
    const t = k / segments;
    const center = curve.getPoint(t);
    const tangent = curve.getTangent(t);
    axisA.crossVectors(tangent, refAxis);
    if (axisA.lengthSq() < 1e-8) axisA.crossVectors(tangent, altAxis);
    axisA.normalize();
    axisB.crossVectors(axisA, tangent).normalize();

    const rootFlare = t < 0.08 ? 1 + (0.08 - t) * 7 : 1;
    const baseRadius =
      (startRadius + (endRadius - startRadius) * Math.pow(t, 0.8)) *
      (1 + 0.09 * Math.sin(t * 17 + phase)) *
      rootFlare;

    for (let j = 0; j < radialSegments; j++) {
      const angle = (j / radialSegments) * TAU;
      uvs.push(t * 2.6, Math.abs((j / radialSegments) * 2 - 1) * 1.1 + 0.05 * Math.sin(t * 11));
      const r = baseRadius * (1 + 0.1 * Math.sin(angle * 3 + t * 6));
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      positions.push(
        center.x + (axisA.x * cosA + axisB.x * sinA) * r,
        center.y + (axisA.y * cosA + axisB.y * sinA) * r,
        center.z + (axisA.z * cosA + axisB.z * sinA) * r,
      );
    }

    if (k < segments) {
      for (let j = 0; j < radialSegments; j++) {
        const i = k * radialSegments + j;
        const next = k * radialSegments + ((j + 1) % radialSegments);
        indices.push(i, i + radialSegments, next, next, i + radialSegments, next + radialSegments);
      }
    }
  }

  return {
    positions: new Float32Array(positions),
    uvs: new Float32Array(uvs),
    indices,
    curve,
  };
}
