import { minifyGlsl } from "./glsl-minify.logic";

const GLSL_MARKER = /\bvoid main\s*\(|\bprecision highp\b|\buniform (float|vec[234]|sampler2D)\b/;

const ADAPTER_ID = /\/features\/garden-scene\/[^/]+\.adapter\.ts/;
const THREE_ID = /\/node_modules\/three\/build\/three\.module\.js$/;

type Span = Readonly<{ start: number; end: number; text: string }>;

type Replacement = Readonly<{ start: number; end: number; output: string }>;

type GlslMinifyPlugin = Readonly<{
  name: string;
  apply: "build";
  transform: (
    this: { parse: (code: string) => unknown },
    code: string,
    id: string,
  ) => { code: string; map: null } | null;
}>;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;

type Node = Readonly<Record<string, unknown>> & { type: string };

const isNode = (value: unknown): value is Node =>
  isRecord(value) && typeof value["type"] === "string";

/** 木の全ての節を、親を先にして並べる */
function nodesOf(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodesOf);
  if (!isNode(value)) return [];
  return [value, ...Object.values(value).flatMap(nodesOf)];
}

/** テンプレートの文字の部分か、入れ子の文字列なら、その中身の位置を返す */
function textSpanOf({ type, start, end, value }: Node, code: string): Span | null {
  if (typeof start !== "number" || typeof end !== "number") return null;
  const source = code.slice(start, end);
  let text: string | null = null;
  if (type === "TemplateElement" && isRecord(value) && typeof value["raw"] === "string") {
    text = value["raw"];
  } else if (type === "Literal" && typeof value === "string") {
    text = source.slice(1, -1);
  }
  if (!text || text.includes("\\")) return null;
  // constraint: テンプレートの文字の部分の範囲は、解析器によって区切りの記号を含むので、中身の位置を探す
  const from = start + source.indexOf(text);
  return { start: from, end: from + text.length, text };
}

/** GLSL の目印を持つテンプレート文字列と、その中に入れ子にした文字列を、詰めた内容に置き換える位置を集める */
function collectTemplates(program: unknown, code: string): Replacement[] {
  const spans = nodesOf(program)
    .filter((node) => node.type === "TemplateLiteral")
    .flatMap((template) => {
      const found = nodesOf(template).flatMap((node) => textSpanOf(node, code) ?? []);
      return found.some((span) => GLSL_MARKER.test(span.text)) ? found : [];
    });
  return [...new Map(spans.map((span) => [span.start, span])).values()].map(
    ({ start, end, text }) => ({ start, end, output: minifyGlsl(text) }),
  );
}

/** `const ShaderChunk = { ... }` の値に使う変数の名前を返す */
function chunkNamesOf(declarators: readonly Node[]): string[] {
  const chunk = declarators.find(({ id }) => isNode(id) && id["name"] === "ShaderChunk");
  const init = chunk?.["init"];
  const properties = isNode(init) ? init["properties"] : null;
  if (!Array.isArray(properties)) return [];
  return properties.flatMap((property: unknown) => {
    const used = isRecord(property) ? property["value"] : null;
    return isNode(used) && typeof used["name"] === "string" ? [used["name"]] : [];
  });
}

/**
 * three のシェーダーの文字列を、詰めた内容に置き換える位置を集める。
 * constraint: three のほかの文字列は変えないので、`ShaderChunk` の値に使う変数の文字列だけを対象にする。
 */
function collectShaderChunks(program: unknown): Replacement[] {
  const declarators = nodesOf(program).filter((node) => node.type === "VariableDeclarator");
  const names = new Set(chunkNamesOf(declarators));
  return declarators.flatMap(({ id, init }) => {
    if (!isNode(id) || typeof id["name"] !== "string" || !names.has(id["name"])) return [];
    if (!isNode(init)) return [];
    const { start, end, value } = init;
    if (typeof start !== "number" || typeof end !== "number" || typeof value !== "string")
      return [];
    return [{ start, end, output: JSON.stringify(minifyGlsl(value)) }];
  });
}

/**
 * ビルドのときに、庭の場面のシェーダーの文字列を詰める。
 * 対象は、GLSL の目印を持つテンプレート文字列と、その中に入れ子にした文字列と、three の `ShaderChunk` の文字列である。
 * @returns Vite のプラグイン
 * @example
 * ```ts
 * defineConfig({ vite: { plugins: [glslMinifyPlugin()] } });
 * ```
 */
export function glslMinifyPlugin(): GlslMinifyPlugin {
  return {
    name: "garden-glsl-minify",
    apply: "build",
    transform(code, id) {
      const isThree = THREE_ID.test(id);
      if (!isThree && !ADAPTER_ID.test(id)) return null;
      const program = this.parse(code);
      const replacements = isThree ? collectShaderChunks(program) : collectTemplates(program, code);
      let result = code;
      for (const { start, end, output } of replacements.toSorted((a, b) => b.start - a.start)) {
        result = result.slice(0, start) + output + result.slice(end);
      }
      return { code: result, map: null };
    },
  };
}
