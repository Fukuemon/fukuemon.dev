import { describe, expect, it } from "vitest";
import { parseFaces, parseFontRules, parseRanges } from "./font-rules";

const FAMILY = "Zen Old Mincho";
const CSS =
  '@font-face{font-family:Zen Old Mincho;font-weight:400;src:url(/_astro/zen-old-mincho-2-400-normal.BODdGfVy.woff2)format("woff2"),url(/_astro/zen-old-mincho-2-400-normal.Cg5S6LfO.woff)format("woff");unicode-range:U+3001-3003,U+FF01}' +
  '@font-face{font-family:STIX Two Text Variable;src:url(/_astro/stix-two-text-latin-wght-normal.Ab3_xY-9.woff2)format("woff2");unicode-range:U+0000-00FF}';
const RULE = `.font-heading{font-family:"Zen Old Mincho", sans-serif}`;

describe("@font-face の読み取り", () => {
  it("指定の書体の woff2 と unicode-range だけを取り出す", () => {
    expect(parseFaces(CSS, FAMILY)).toStrictEqual([
      {
        url: "/_astro/zen-old-mincho-2-400-normal.BODdGfVy.woff2",
        ranges: [
          [0x3001, 0x3003],
          [0xff01, 0xff01],
        ],
      },
    ]);
  });

  it("引用符で囲んだ書体名も読む", () => {
    const quoted = CSS.replace("font-family:Zen Old Mincho", 'font-family:"Zen Old Mincho"');
    expect(parseFaces(quoted, FAMILY)).toHaveLength(1);
  });

  it("範囲と単独の字を読み分ける", () => {
    expect(parseRanges("U+0-FF, U+131")).toStrictEqual([
      [0, 0xff],
      [0x131, 0x131],
    ]);
  });

  it("ワイルドカードを、下端を 0、上端を F にして読む", () => {
    expect(parseRanges("U+??, U+1F??")).toStrictEqual([
      [0, 0xff],
      [0x1f00, 0x1fff],
    ]);
  });

  it("読めない値のとき、ビルドを止める", () => {
    expect(() => parseRanges("U+zz")).toThrow("読めない");
  });
});

describe("書体を当てるセレクタの読み取り", () => {
  it("書体を font-family に持つ規則のクラスを集める", () => {
    const css = `${RULE}.text-sm{font-size:1rem}.other{font-family:sans-serif}`;
    expect(parseFontRules(css, FAMILY)).toStrictEqual({
      classes: new Set(["font-heading"]),
      unresolved: [],
    });
  });

  it("@media の中のバリアントと、擬似要素のクラスのエスケープを外す", () => {
    const css = `@media (min-width:48rem){.md\\:font-heading{font-family:"Zen Old Mincho"}}.placeholder\\:font-heading::placeholder{font-family:"Zen Old Mincho"}`;
    expect(parseFontRules(css, FAMILY)).toStrictEqual({
      classes: new Set(["md:font-heading", "placeholder:font-heading"]),
      unresolved: [],
    });
  });

  it("@font-face は規則に数えない", () => {
    expect(parseFontRules('@font-face{font-family:"Zen Old Mincho"}', FAMILY)).toStrictEqual({
      classes: new Set(),
      unresolved: [],
    });
  });

  it("unicode-range のない @font-face は、対象に数えない", () => {
    const css = "@font-face{font-family:Zen Old Mincho;src:url(/_astro/a.AAAAAAAA.woff2)}";
    expect(parseFaces(css, FAMILY)).toStrictEqual([]);
  });

  it("@charset の直後の規則も読む", () => {
    expect(parseFontRules(`@charset "UTF-8";${RULE}`, FAMILY).classes).toStrictEqual(
      new Set(["font-heading"]),
    );
  });

  it("クラス 1 つでは表せないセレクタは、特定できないものとして返す", () => {
    const css = `.prose h2,h1{font-family:"Zen Old Mincho"}`;
    expect(parseFontRules(css, FAMILY)).toStrictEqual({
      classes: new Set(),
      unresolved: [".prose h2", "h1"],
    });
  });

  it.each([
    [
      "変数を参照する規則",
      `:root{--font-heading:"Zen Old Mincho",sans-serif}.a{font-family:var(--font-heading)}`,
      ["var(--font-heading)"],
    ],
    ["2 番目以降", `.a{font-family:"STIX Two","Zen Old Mincho"}`, [".a"]],
    ["ショートハンド", `.a{font:600 1rem "Zen Old Mincho"}`, [".a"]],
  ])("書体を先頭に書かない規則（%s）は、特定できないものとして返す", (_, css, unresolved) => {
    expect(parseFontRules(css, FAMILY)).toStrictEqual({ classes: new Set(), unresolved });
  });

  it("書体名の大文字と小文字を区別しない", () => {
    expect(parseFontRules('.a{font-family:"zen old mincho"}', FAMILY).classes).toStrictEqual(
      new Set(["a"]),
    );
  });

  it("書体を変数に宣言するだけで、どこからも参照しないときは、規則に数えない", () => {
    const css = `:root{--font-heading:"Zen Old Mincho",sans-serif;--x:1}${RULE}`;
    expect(parseFontRules(css, FAMILY)).toStrictEqual({
      classes: new Set(["font-heading"]),
      unresolved: [],
    });
  });
});
