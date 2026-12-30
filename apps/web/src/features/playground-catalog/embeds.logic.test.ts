import { describe, expect, it } from "vitest";
import {
  listCodeBlocks,
  listEmbedNames,
  listImageUrls,
  parseArticleMarkdown,
} from "./embeds.logic";

describe("原稿のコードブロック", () => {
  it("言語、meta、中身と、frontmatter を含む原稿の行の番号を返す", () => {
    const md =
      '---\ncontentId: post-a\n---\n\n本文\n\n> ```ts title="a.ts"\n> 1\n> ```\n\n```\n```\n';
    expect(listCodeBlocks(md)).toStrictEqual([
      { lang: "ts", meta: 'title="a.ts"', value: "1", line: 7 },
      { lang: null, meta: null, value: "", line: 11 },
    ]);
  });
});

describe("脚注の中のコードブロック", () => {
  it("言語を返す", () => {
    const md = "本文[^a]\n\n[^a]: 注\n\n    ```cobol\n    x\n    ```\n";
    expect(listCodeBlocks(md)).toStrictEqual([{ lang: "cobol", meta: null, value: "x", line: 5 }]);
  });
});

describe("原稿の画像の参照先", () => {
  it("画像と参照の形の画像の参照先を、行の番号と返す", () => {
    const md =
      "---\ncontentId: a\n---\n\n![a](./a.png)\n![b][ref]\n\n[ref]: ./b.svg\n\n本文[^n]\n\n[^n]: ![c](c.gif)\n";
    expect(listImageUrls(md)).toStrictEqual([
      { url: "./a.png", line: 5 },
      { url: "./b.svg", line: 6 },
      { url: "c.gif", line: 12 },
    ]);
  });
});

describe("原稿の埋め込みの名前", () => {
  it("playground のフェンスの中身を、書いた順に返す", () => {
    const md = "本文\n\n```playground\nfirst\n```\n\n> ```playground\n> second\n> ```\n";
    expect(listEmbedNames(md)).toStrictEqual(["first", "second"]);
  });

  it("ほかの言語のフェンスは数えない", () => {
    expect(listEmbedNames("```js\nplayground\n```\n")).toStrictEqual([]);
  });
});

describe("記事の frontmatter の解析", () => {
  it("引用符付きのキーと通常のキーを、Astro と同じ形で読む", () => {
    const md = '---\n"status": published\ncontentId: post-a\n---\n\n本文\n';
    expect(parseArticleMarkdown(md)).toStrictEqual({
      frontmatter: { status: "published", contentId: "post-a" },
      content: "\n\n本文\n",
    });
  });

  it("frontmatter が無い文書は、空のオブジェクトと元の本文を返す", () => {
    expect(parseArticleMarkdown("本文だけ\n")).toStrictEqual({
      frontmatter: {},
      content: "本文だけ\n",
    });
  });
});
