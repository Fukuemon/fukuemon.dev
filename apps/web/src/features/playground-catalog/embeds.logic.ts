import type { Code, Root, RootContent } from "mdast";
import remarkParse from "remark-parse";
import { unified } from "unified";

/** 実行環境を埋め込むコードフェンスの言語 */
export const PLAYGROUND_LANG = "playground";

function codeBlocks(node: Root | RootContent): Code[] {
  if (node.type === "code") return [node];
  return "children" in node ? node.children.flatMap(codeBlocks) : [];
}

/** 記事の Markdown の、`playground` のコードフェンスに書いた埋め込みの名前 */
export function listEmbedNames(markdown: string): string[] {
  if (!markdown.includes(PLAYGROUND_LANG)) return [];
  return codeBlocks(unified().use(remarkParse).parse(markdown))
    .filter((code) => code.lang === PLAYGROUND_LANG)
    .map((code) => code.value.trim());
}
