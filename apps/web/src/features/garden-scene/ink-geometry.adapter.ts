import { BufferGeometry, type CatmullRomCurve3, Float32BufferAttribute } from "three";
import {
  generateRockMeshData,
  generateTubeMeshData,
  type Point3,
  type RockOptions,
  type TubeOptions,
} from "./ink-geometry.logic";

/** 生成した管のジオメトリと中心曲線 */
export type TubeGeometryResult = Readonly<{
  geometry: BufferGeometry;
  curve: CatmullRomCurve3;
}>;

/**
 * 球を複数の平面で削った石の `BufferGeometry` を構築する。
 * @param seed 乱数シード
 * @param scale `[sx, sy, sz]` の各軸の半径倍率（m）
 * @param options 細分化レベルと削り面の数
 * @returns 法線を計算済みの石ジオメトリ
 * @example
 * ```ts
 * const geometry = createRockGeometry(4, [0.54, 0.4, 0.42]);
 * ```
 */
export function createRockGeometry(
  seed: number,
  scale: Point3,
  options: RockOptions = {},
): BufferGeometry {
  const data = generateRockMeshData(seed, scale, options);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(data.positions, 3));
  geometry.setIndex([...data.indices]);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * 制御点の列に沿って先が細る管の `BufferGeometry` と中心曲線を構築する。
 * @param points 中心曲線を通る制御点の列（m）
 * @param startRadius 始点の半径（m）
 * @param endRadius 終点の半径（m）
 * @param options 分割数と乱数シード
 * @returns 法線を計算済みの管ジオメトリと中心曲線
 * @example
 * ```ts
 * const { geometry, curve } = createTubeGeometry([[0, 0, 0], [0.2, 1.5, 0], [0.8, 2.8, 0]], 0.15, 0.06);
 * ```
 */
export function createTubeGeometry(
  points: readonly Point3[],
  startRadius: number,
  endRadius: number,
  options: TubeOptions = {},
): TubeGeometryResult {
  const data = generateTubeMeshData(points, startRadius, endRadius, options);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(data.positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(data.uvs, 2));
  geometry.setIndex([...data.indices]);
  geometry.computeVertexNormals();
  return { geometry, curve: data.curve };
}
