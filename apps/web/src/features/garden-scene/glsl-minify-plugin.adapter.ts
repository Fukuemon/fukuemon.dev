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

const isNode = (value: unknown): value is Readonly<Record<string, unknown>> & { type: string } =>
  isRecord(value) && typeof value["type"] === "string";

function walk(value: unknown, visit: (node: Record<string, unknown> & { type: string }) => void) {
  if (Array.isArray(value)) {
    for (const child of value) walk(child, visit);
    return;
  }
  if (!isNode(value)) return;
  visit(value);
  for (const child of Object.values(value)) walk(child, visit);
}

/** テンプレート文字列の中の、文字の部分と、入れ子の文字列の位置を集める */
function collectText(template: unknown, code: string): Span[] {
  const spans: Span[] = [];
  walk(template, (node) => {
    const { start, end, value } = node;
    if (typeof start !== "number" || typeof end !== "number") return;
    const source = code.slice(start, end);
    let text: string | null = null;
    if (node.type === "TemplateElement" && isRecord(value) && typeof value["raw"] === "string") {
      text = value["raw"];
    } else if (node.type === "Literal" && typeof value === "string") {
      text = source.slice(1, -1);
    }
    if (!text || text.includes("\\")) return;
    // constraint: テンプレートの文字の部分の範囲は、解析器によって区切りの記号を含むので、中身の位置を探す
    const from = start + source.indexOf(text);
    spans.push({ start: from, end: from + text.length, text });
  });
  return spans;
}

/** GLSL の目印を持つテンプレート文字列と、その中に入れ子にした文字列を、詰めた内容に置き換える位置を集める */
function collectTemplates(program: unknown, code: string): Replacement[] {
  const spans: Span[] = [];
  walk(program, (node) => {
    if (node.type !== "TemplateLiteral") return;
    const found = collectText(node, code);
    if (found.some((span) => GLSL_MARKER.test(span.text))) spans.push(...found);
  });
  return [...new Map(spans.map((span) => [span.start, span])).values()].map(
    ({ start, end, text }) => ({ start, end, output: minifyGlsl(text) }),
  );
}

/**
 * three のシェーダーの文字列を、詰めた内容に置き換える位置を集める。
 * constraint: three のほかの文字列は変えないので、`ShaderChunk` の値に使う変数の文字列だけを対象にする。
 */
function collectShaderChunks(program: unknown): Replacement[] {
  const strings = new Map<string, Readonly<{ start: number; end: number; value: string }>>();
  const chunkNames = new Set<string>();
  walk(program, (node) => {
    const { id, init } = node;
    if (node.type !== "VariableDeclarator" || !isNode(id) || !isNode(init)) return;
    const name = id["name"];
    if (typeof name !== "string") return;
    const { start, end, value, properties } = init;
    if (init.type === "Literal" && typeof value === "string") {
      if (typeof start === "number" && typeof end === "number") {
        strings.set(name, { start, end, value });
      }
    } else if (name === "ShaderChunk" && Array.isArray(properties)) {
      for (const property of properties) {
        const used: unknown = isRecord(property) ? property["value"] : null;
        if (isNode(used) && typeof used["name"] === "string") chunkNames.add(used["name"]);
      }
    }
  });
  return [...chunkNames].flatMap((name) => {
    const found = strings.get(name);
    if (!found) return [];
    const { start, end, value } = found;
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
