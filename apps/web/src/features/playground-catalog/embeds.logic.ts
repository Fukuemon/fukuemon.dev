import { parseFrontmatter } from "@astrojs/markdown-remark";
import type { Code, Root, RootContent } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

/** 実行環境を埋め込むコードフェンスの言語 */
export const PLAYGROUND_LANG = "playground";

/** 構文木の節を、文書の順に全て並べる */
function nodesOf(node: Root | RootContent): (Root | RootContent)[] {
  return [node, ...("children" in node ? node.children.flatMap(nodesOf) : [])];
}

const codeBlocks = (tree: Root): Code[] => nodesOf(tree).filter((node) => node.type === "code");

/** 記事の Markdown を frontmatter と本文に分ける。Astro のビルドと同じパーサーを使う。 */
export function parseArticleMarkdown(source: string): Readonly<{
  frontmatter: Record<string, unknown>;
  content: string;
}> {
  const { frontmatter, content } = parseFrontmatter(source);
  return { frontmatter, content };
}

const parseCodeBlocks = (markdown: string): Code[] =>
  codeBlocks(unified().use(remarkParse).parse(markdown));

/** GFM で読んだ本文の構文木と、原稿の中で本文より前にある行の数 */
function parseGfm(source: string): Readonly<{ tree: Root; skipped: number }> {
  const { content } = parseArticleMarkdown(source);
  return {
    tree: unified().use(remarkParse).use(remarkGfm).parse(content),
    skipped: source.slice(0, source.length - content.length).split("\n").length - 1,
  };
}

/** 記事の Markdown のコードブロックの言語、meta、中身と、開始の行の番号。行は frontmatter を含む原稿の先頭から数える。 */
export function listCodeBlocks(
  source: string,
): Readonly<{ lang: string | null; meta: string | null; value: string; line: number }>[] {
  // constraint: 脚注の中のフェンスは、GFM で読まないと字下げのコードになり、言語が取れない
  const { tree, skipped } = parseGfm(source);
  return codeBlocks(tree).map((code) => ({
    lang: code.lang ?? null,
    meta: code.meta ?? null,
    value: code.value,
    line: skipped + (code.position?.start.line ?? 1),
  }));
}

/** 記事の Markdown の画像の参照先と、画像を書いた行の番号。参照の形の画像は、定義の参照先を返す。 */
export function listImageUrls(source: string): Readonly<{ url: string; line: number }>[] {
  const { tree, skipped } = parseGfm(source);
  const nodes = nodesOf(tree);
  const definitions = new Map<string, string>();
  for (const node of nodes) {
    if (node.type === "definition" && !definitions.has(node.identifier)) {
      definitions.set(node.identifier, node.url);
    }
  }
  return nodes.flatMap((node) => {
    if (node.type !== "image" && node.type !== "imageReference") return [];
    const url = node.type === "image" ? node.url : definitions.get(node.identifier);
    return url === undefined ? [] : [{ url, line: skipped + (node.position?.start.line ?? 1) }];
  });
}

/** 記事の Markdown の本文にある HTML の節の中身と、開始の行の番号。コードの中の `<` は HTML の節にならない。 */
export function listHtmlNodes(source: string): Readonly<{ value: string; line: number }>[] {
  const { tree, skipped } = parseGfm(source);
  return nodesOf(tree)
    .filter((node) => node.type === "html")
    .map((node) => ({ value: node.value, line: skipped + (node.position?.start.line ?? 1) }));
}

/** 記事の Markdown の、`playground` のコードフェンスに書いた埋め込みの名前 */
export function listEmbedNames(markdown: string): string[] {
  if (!markdown.includes(PLAYGROUND_LANG)) return [];
  return parseCodeBlocks(markdown)
    .filter((code) => code.lang === PLAYGROUND_LANG)
    .map((code) => code.value.trim());
}
