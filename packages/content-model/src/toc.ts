const SECTION_DEPTH = 2;

/** 目次の 1 項目。h2 見出しの識別子・文言と、その章の本文量を持つ。 */
export type TocItem = {
  slug: string;
  text: string;
  /** その章の本文量。罫の長さに使う */
  weight: number;
};

/** Markdown の見出し 1 件。Astro などが抽出した深さ・スラッグ・見出しテキストを表す。 */
export type Heading = { depth: number; slug: string; text: string };

const H2 = /^##\s+(?!#)/;

/**
 * h2 ごとの本文量を数える。
 * 見出し行そのものと、コードフェンスの中身は数えない。
 * コードは分量の指標として本文と釣り合わないため。
 *
 * @param markdown - 記事の Markdown 本文
 * @param headings - 記事から抽出した見出し一覧
 * @returns h2 見出しごとの目次項目と本文量。h2 が無いときは空の配列
 * @example
 * buildToc("## 概要\n本文です。\n", [{ depth: 2, slug: "overview", text: "概要" }]);
 * // => [{ slug: "overview", text: "概要", weight: 5 }]
 */
export function buildToc(markdown: string, headings: readonly Heading[]): TocItem[] {
  const h2 = headings.filter((h) => h.depth === SECTION_DEPTH);
  if (h2.length === 0) return [];

  const counts = sectionSizes(markdown);
  return h2.map((h, i) => ({
    slug: h.slug,
    text: h.text,
    weight: counts[i] ?? 0,
  }));
}

function sectionSizes(markdown: string): number[] {
  const sizes: number[] = [];
  let fence = false;
  let started = false;
  let acc = 0;

  for (const line of markdown.split("\n")) {
    if (line.trimStart().startsWith("```")) {
      fence = !fence;
      continue;
    }
    if (!fence && H2.test(line)) {
      if (started) sizes.push(acc);
      started = true;
      acc = 0;
      continue;
    }
    if (!started || fence) continue;
    acc += line.trim().length;
  }
  if (started) sizes.push(acc);
  return sizes;
}
