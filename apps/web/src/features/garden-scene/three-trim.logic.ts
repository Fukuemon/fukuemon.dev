import { present } from "../../shared/lib/present.logic";

/** 新しい庭の材質が読む `ShaderChunk`。`ShaderMaterial` の前置きの 2 つと、`MeshBasicMaterial` の 2 つ */
export const CHUNK_ROOTS: readonly string[] = [
  "meshbasic_vert",
  "meshbasic_frag",
  "tonemapping_pars_fragment",
  "colorspace_pars_fragment",
];

// constraint: 材質を中で作る three の部品は、空にした `ShaderChunk` を使いうる。足す前に、中で材質を作らないかを three のコードで確かめる
const ALLOWED_THREE_NAMES = new Set([
  "BackSide",
  "BoxGeometry",
  "BufferGeometry",
  "Camera",
  "CanvasTexture",
  "CatmullRomCurve3",
  "CircleGeometry",
  "Color",
  "ColorManagement",
  "ConeGeometry",
  "CylinderGeometry",
  "DataTexture",
  "DoubleSide",
  "ExtrudeGeometry",
  "Float32BufferAttribute",
  "FrontSide",
  "Group",
  "IcosahedronGeometry",
  "InstancedBufferAttribute",
  "InstancedBufferGeometry",
  "LineCurve3",
  "LinearFilter",
  "LinearMipmapLinearFilter",
  "LinearSRGBColorSpace",
  "Material",
  "Mesh",
  "MeshBasicMaterial",
  "NoColorSpace",
  "NormalBlending",
  "PCFSoftShadowMap",
  "PerspectiveCamera",
  "PlaneGeometry",
  "RGBAFormat",
  "RepeatWrapping",
  "Scene",
  "ShaderMaterial",
  "Shape",
  "Sphere",
  "SphereGeometry",
  "Texture",
  "Vector2",
  "Vector3",
  "Vector4",
  "WebGLRenderer",
]);

/**
 * シェーダーの文字列が `#include` で読む名前を返す。
 * @example
 * ```ts
 * includesOf("#include <common>"); // ["common"]
 * ```
 */
export const includesOf = (source: string): string[] =>
  [...source.matchAll(/#include +<([\w./]+)>/g)].map((match) => present(match[1]));

/**
 * 残す名前から `#include` でたどれる `ShaderChunk` の名前を返す。
 * @param chunks - `ShaderChunk` の名前と中身
 * @throws 残す名前かたどった先が `chunks` に無いとき
 * @example
 * ```ts
 * keptChunks(new Map([["a", "#include <b>"], ["b", ""]]), ["a"]); // Set { "a", "b" }
 * ```
 */
export function keptChunks(
  chunks: ReadonlyMap<string, string>,
  roots: readonly string[] = CHUNK_ROOTS,
): ReadonlySet<string> {
  const kept = new Set(roots);
  // constraint: Set は、繰り返しの途中で足した値もたどる
  for (const name of kept) {
    const source = chunks.get(name);
    if (source === undefined) throw new Error(`残す ShaderChunk の ${name} が three に無い`);
    for (const included of includesOf(source)) kept.add(included);
  }
  return kept;
}

/**
 * `three` から読む名前のうち、許す一覧に無いものを返す。名前空間の import と再エクスポートは `*` で渡す。
 * @example
 * ```ts
 * forbiddenThreeNames(["Mesh", "MeshStandardMaterial"]); // ["MeshStandardMaterial"]
 * ```
 */
export const forbiddenThreeNames = (names: readonly string[]): string[] =>
  names.filter((name) => !ALLOWED_THREE_NAMES.has(name));
