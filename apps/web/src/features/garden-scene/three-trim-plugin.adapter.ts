import {
  chunkNamesOf,
  isNode,
  isRecord,
  nodesOf,
  THREE_ID,
  type Node,
} from "./glsl-minify-plugin.adapter";
import { forbiddenThreeNames, includesOf, keptChunks } from "./three-trim.logic";

type Context = Readonly<{
  parse: (code: string) => unknown;
  error: (message: string) => never;
}>;

type ThreeTrimPlugin = Readonly<{
  name: string;
  apply: "build";
  buildStart: (options: { input?: unknown }) => void;
  transform: (this: Context, code: string, id: string) => { code: string; map: null } | null;
  buildEnd: (this: Context, error?: Error) => void;
}>;

type Chunk = Readonly<{ start: number; end: number; source: string }>;

/** `ShaderChunk` の名前ごとに、値の文字列と、その位置を返す */
function chunksOf(program: unknown): Map<string, Chunk> {
  const declarators = nodesOf(program).filter((node) => node.type === "VariableDeclarator");
  const variables = new Set(chunkNamesOf(declarators));
  const values = new Map<string, Chunk>();
  for (const { id, init } of declarators) {
    if (!isNode(id) || typeof id["name"] !== "string" || !variables.has(id["name"])) continue;
    if (!isNode(init)) continue;
    const { start, end, value } = init;
    if (typeof start !== "number" || typeof end !== "number" || typeof value !== "string") continue;
    values.set(id["name"], { start, end, source: value });
  }
  const object = declarators.find(({ id }) => isNode(id) && id["name"] === "ShaderChunk")?.["init"];
  const properties = isNode(object) ? object["properties"] : null;
  if (!Array.isArray(properties)) return new Map();
  return new Map(
    properties.flatMap((property: unknown): [string, Chunk][] => {
      if (!isRecord(property)) return [];
      const { key, value } = property;
      if (!isNode(key) || !isNode(value)) return [];
      const chunk = values.get(String(value["name"]));
      return chunk ? [[String(key["name"]), chunk]] : [];
    }),
  );
}

const isThreeSource = (source: unknown): boolean =>
  isNode(source) && typeof source["value"] === "string" && /^three(\/|$)/.test(source["value"]);

/** `three` から読んでいる名前を返す。名前空間の import、動的な import、`three/` の下の import、再エクスポートは `*` にする */
function threeNamesOf(node: Node): string[] {
  if (["ImportExpression", "ExportAllDeclaration", "ExportNamedDeclaration"].includes(node.type)) {
    return isThreeSource(node["source"]) ? ["*"] : [];
  }
  if (node.type !== "ImportDeclaration" || !isThreeSource(node["source"])) return [];
  const { source, specifiers } = node;
  if (!isNode(source) || source["value"] !== "three" || !Array.isArray(specifiers)) return ["*"];
  return specifiers.map((specifier: unknown) => {
    const imported = isRecord(specifier) ? specifier["imported"] : null;
    return isNode(imported) ? String(imported["name"]) : "*";
  });
}

/**
 * 新しい庭のバンドルから、使わない three の `ShaderChunk` の文字列を空にする。
 * 空にした文字列を使う書き方があるときと、残す名前が three に無いときは、ビルドを失敗させる。
 * 対象の書き方は、許す一覧に無い名前を `three` から読むこと（名前空間の import、動的な import、`three/` の下の import、
 * 再エクスポートを含む）、`scene.background`、残さない名前の `#include` である。
 * @param entry - 当てるバンドルの入口のファイル名の末尾。省くと全てのバンドルに当てる
 * @returns Vite のプラグイン
 * @example
 * ```ts
 * defineConfig({ vite: { worker: { plugins: () => [threeTrimPlugin({ entry: "a.ts" })] } } });
 * ```
 */
export function threeTrimPlugin({ entry }: { entry?: string } = {}): ThreeTrimPlugin {
  let active = entry === undefined;
  let kept: ReadonlySet<string> | null = null;
  const includes = new Map<string, string>();
  return {
    name: "garden-three-trim",
    apply: "build",
    buildStart({ input }) {
      if (entry === undefined) return;
      const inputs: unknown[] = isRecord(input) ? Object.values(input) : [input].flat();
      active = inputs.some((value) => typeof value === "string" && value.endsWith(entry));
    },
    transform(code, id) {
      if (!active) return null;
      if (THREE_ID.test(id)) {
        const chunks = chunksOf(this.parse(code));
        kept = keptChunks(new Map([...chunks].map(([name, { source }]) => [name, source])));
        let result = code;
        for (const [name, { start, end }] of [...chunks].toSorted(
          (a, b) => b[1].start - a[1].start,
        )) {
          if (!kept.has(name)) result = result.slice(0, start) + '""' + result.slice(end);
        }
        return { code: result, map: null };
      }
      if (id.includes("/node_modules/")) return null;
      const names = nodesOf(this.parse(code)).flatMap(threeNamesOf);
      const forbidden = forbiddenThreeNames(names);
      if (/\.background\s*=/.test(code)) forbidden.push("scene.background");
      if (forbidden.length > 0) {
        this.error(
          `${id} が、許す一覧に無い名前を使っている: ${forbidden.join(", ")}。一覧に足す前に、空にした ShaderChunk を使わないかを確かめる`,
        );
      }
      for (const name of includesOf(code)) includes.set(name, id);
      return null;
    },
    buildEnd(error) {
      if (!active || error) return;
      if (kept === null) this.error("three.module.js が、バンドルに見つからない");
      for (const [name, id] of includes) {
        if (!kept.has(name)) this.error(`${id} が、空にした ShaderChunk を読んでいる: ${name}`);
      }
    },
  };
}
