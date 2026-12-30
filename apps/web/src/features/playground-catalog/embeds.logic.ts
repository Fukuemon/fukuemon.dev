import { parseFrontmatter } from "@astrojs/markdown-remark";
import type { Code, Root, RootContent } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

/** 実行環境を埋め込むコードフェンスの言語 */
export const PLAYGROUND_LANG = "playground";

function codeBlocks(node: Root | RootContent): Code[] {
  if (node.type === "code") return [node];
  return "children" in node ? node.children.flatMap(codeBlocks) : [];
}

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

/** 記事の Markdown のコードブロックの言語と、開始の行の番号。行は frontmatter を含む原稿の先頭から数える。 */
export function listCodeBlocks(source: string): Readonly<{ lang: string | null; line: number }>[] {
  const { content } = parseArticleMarkdown(source);
  const skipped = source.slice(0, source.length - content.length).split("\n").length - 1;
  // constraint: 脚注の中のフェンスは、GFM で読まないと字下げのコードになり、言語が取れない
  return codeBlocks(unified().use(remarkParse).use(remarkGfm).parse(content)).map((code) => ({
    lang: code.lang ?? null,
    line: skipped + (code.position?.start.line ?? 1),
  }));
}

/** 記事の Markdown の、`playground` のコードフェンスに書いた埋め込みの名前 */
export function listEmbedNames(markdown: string): string[] {
  if (!markdown.includes(PLAYGROUND_LANG)) return [];
  return parseCodeBlocks(markdown)
    .filter((code) => code.lang === PLAYGROUND_LANG)
    .map((code) => code.value.trim());
}
