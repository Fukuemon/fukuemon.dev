import { describe, expect, it } from "vitest";
import { listEmbedNames } from "./embeds.logic";

describe("原稿の埋め込みの名前", () => {
  it("playground のフェンスの中身を、書いた順に返す", () => {
    const md = "本文\n\n```playground\nfirst\n```\n\n> ```playground\n> second\n> ```\n";
    expect(listEmbedNames(md)).toStrictEqual(["first", "second"]);
  });

  it("ほかの言語のフェンスは数えない", () => {
    expect(listEmbedNames("```js\nplayground\n```\n")).toStrictEqual([]);
  });
});
