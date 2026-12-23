import { describe, expect, it } from "vitest";
import { listEmbedNames, parseArticleMarkdown } from "./embeds.logic";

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
