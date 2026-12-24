import { present } from "../../shared/lib/present.logic";

/** 新しい庭の材質が読む `ShaderChunk`。`ShaderMaterial` の前置きの 2 つと、`MeshBasicMaterial` の 2 つ */
export const CHUNK_ROOTS: readonly string[] = [
  "meshbasic_vert",
  "meshbasic_frag",
  "tonemapping_pars_fragment",
  "colorspace_pars_fragment",
];

// constraint: `Material` は `instanceof` の判定に使う基底の class で、シェーダーを持たない
const ALLOWED_MATERIALS = new Set(["Material", "ShaderMaterial", "MeshBasicMaterial"]);

// constraint: 次の 5 つは、材質を渡さずに作ると、`ShaderMaterial` でない材質が使われる
const DEFAULT_MATERIAL_OBJECTS = new Set(["Line", "LineLoop", "LineSegments", "Points", "Sprite"]);

/**
 * シェーダーの文字列が `#include` で読む名前を返す。
 * @example
 * ```ts
 * includesOf("#include <common>"); // ["common"]
 * ```
 */
export const includesOf = (source: string): string[] =>
  [...source.matchAll(/#include <(\w+)>/g)].map((match) => present(match[1]));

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
  const kept = new Set<string>();
  const visit = (name: string): void => {
    if (kept.has(name)) return;
    const source = chunks.get(name);
    if (source === undefined) throw new Error(`残す ShaderChunk の ${name} が three に無い`);
    kept.add(name);
    includesOf(source).forEach(visit);
  };
  roots.forEach(visit);
  return kept;
}

/**
 * `three` から読む名前のうち、空にした `ShaderChunk` を使うものを返す。名前空間の import は `*` で渡す。
 * @example
 * ```ts
 * forbiddenThreeNames(["Mesh", "MeshStandardMaterial"]); // ["MeshStandardMaterial"]
 * ```
 */
export const forbiddenThreeNames = (names: readonly string[]): string[] =>
  names.filter(
    (name) =>
      name === "*" ||
      DEFAULT_MATERIAL_OBJECTS.has(name) ||
      (name.endsWith("Material") && !ALLOWED_MATERIALS.has(name)),
  );
