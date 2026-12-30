import { present } from "../../../shared/lib/present.logic";
import { minifyGlsl, minifyGlslPieces } from "./glsl-minify.logic";

const GLSL_MARKER = /\bvoid main\s*\(|\bprecision highp\b|\buniform (float|vec[234]|sampler2D)\b/;

const ADAPTER_ID = /\/features\/garden-scene\/(?:[^/]+\/)?[^/]+\.adapter\.ts/;
export const THREE_ID = /\/node_modules\/three\/build\/three\.module\.js$/;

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

export const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;

export type Node = Readonly<Record<string, unknown>> & { type: string };

export const isNode = (value: unknown): value is Node =>
  isRecord(value) && typeof value["type"] === "string";

/** 木の全ての節を、親を先にして並べる */
export function nodesOf(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodesOf);
  if (!isNode(value)) return [];
  return [value, ...Object.values(value).flatMap(nodesOf)];
}

/** テンプレートの文字の部分か、文字列の、中身の位置を返す。`\` を含むときは null */
function textSpanOf({ type, start, end, value }: Node, code: string): Span | null {
  if (typeof start !== "number" || typeof end !== "number") return null;
  const source = code.slice(start, end);
  let text: string | null = null;
  if (type === "TemplateElement" && isRecord(value) && typeof value["raw"] === "string") {
    text = value["raw"];
  } else if (type === "Literal" && typeof value === "string") {
    text = source.slice(1, -1);
  }
  if (text === null || text.includes("\\")) return null;
  // constraint: テンプレートの文字の部分の範囲は、解析器によって区切りの記号を含むので、中身の位置を探す
  const from = start + source.indexOf(text);
  return { start: from, end: from + text.length, text };
}

/**
 * GLSL として差し込まれる文字列の節を集める。テンプレートの終わりの文字の部分は最後に置く。
 * 三項演算子の条件は、差し込まれないので含めない。
 * 埋め込みの結果が、文字列、三項演算子、テンプレートだけで決まらないときは null。
 */
function glslNodesOf(node: unknown): Node[] | null {
  if (!isNode(node)) return null;
  if (node.type === "ConditionalExpression")
    return joinNodes([node["consequent"], node["alternate"]].map(glslNodesOf));
  if (node.type === "Literal") return typeof node["value"] === "string" ? [node] : null;
  const { quasis, expressions } = node;
  if (node.type !== "TemplateLiteral" || !Array.isArray(quasis) || !Array.isArray(expressions))
    return null;
  const inner = joinNodes(expressions.map(glslNodesOf));
  if (inner === null) return null;
  return [...quasis.slice(0, -1).filter(isNode), ...inner, ...quasis.slice(-1).filter(isNode)];
}

/** 1 つでも null があれば null */
function joinNodes(lists: readonly (Node[] | null)[]): Node[] | null {
  const known = lists.filter((list) => list !== null);
  return known.length === lists.length ? known.flat() : null;
}

/** 1 つのテンプレートを詰めた内容に置き換える位置を返す。安全に詰められないときは空 */
function replacementsOf(template: Node, code: string): Replacement[] {
  const nodes = glslNodesOf(template);
  if (nodes === null) return [];
  const spans = nodes.flatMap((node) => textSpanOf(node, code) ?? []);
  // constraint: `\` を含む断片は、コメントや `#` の行が埋め込みをまたぐかを調べられないので、テンプレートごと詰めない
  if (spans.length !== nodes.length) return [];
  if (!spans.some((span) => GLSL_MARKER.test(span.text))) return [];
  const outputs = minifyGlslPieces(spans.map((span) => span.text));
  if (outputs === null) return [];
  return spans.map(({ start, end }, index) => ({ start, end, output: present(outputs[index]) }));
}

/** ほかのテンプレートの中にない、テンプレート文字列を集める */
function outerTemplatesOf(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(outerTemplatesOf);
  if (!isNode(value)) return [];
  if (value.type === "TemplateLiteral") return [value];
  return Object.values(value).flatMap(outerTemplatesOf);
}

/** GLSL の目印を持つテンプレート文字列と、そこに差し込む文字列を、詰めた内容に置き換える位置を集める */
const collectTemplates = (program: unknown, code: string): Replacement[] =>
  outerTemplatesOf(program).flatMap((template) => replacementsOf(template, code));

/** `const ShaderChunk = { ... }` の値に使う変数の名前を返す */
export function chunkNamesOf(declarators: readonly Node[]): string[] {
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
 * 対象は、GLSL の目印を持つテンプレート文字列と、そこに GLSL として差し込む文字列と、three の `ShaderChunk` の文字列である。
 * コメントか `#` の行が埋め込みをまたぐテンプレート、断片の端が `/` か `*` のテンプレート、
 * 埋め込みの結果が文字列、三項演算子、テンプレートだけで決まらないテンプレートは、詰めない。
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
