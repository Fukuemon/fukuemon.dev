import { describe, expect, it } from "vitest";
import { htmlChars, styleTexts } from "./used-chars";

const FAMILY = "Zen Old Mincho";
const RULE = `.font-heading{font-family:"Zen Old Mincho", sans-serif}`;
const heading = (text: string) => `<h1 class="font-heading">${text}</h1>`;
const sorted = (chars: Set<string>) => [...chars].sort().join("");

describe("書体を当てる要素の字", () => {
  const options = { classes: new Set(["font-heading", "md:font-heading"]), family: FAMILY };

  it("クラスを持つ要素の字を集め、ほかの要素の字は集めない", () => {
    expect(sorted(htmlChars(`${heading("あい")}<p>うえ</p>`, options))).toBe("あい");
  });

  it("子孫の字も集める", () => {
    const html = `<h2 class="font-heading">あ<span>い<b>う</b></span></h2>`;
    expect(sorted(htmlChars(html, options))).toBe("あいう");
  });

  it("バリアントのクラスを持つ要素の字も集める", () => {
    expect(sorted(htmlChars(`<p class="x md:font-heading">あ</p>`, options))).toBe("あ");
  });

  it("placeholder、value、alt の字を集める", () => {
    const html = `<input class="font-heading" placeholder="あ" value="い"><img class="font-heading" alt="う">`;
    expect(sorted(htmlChars(html, options))).toBe("あいう");
  });

  it("クラスを持たない要素の placeholder は集めない", () => {
    expect(sorted(htmlChars(`<input placeholder="あ">`, options))).toBe("");
  });

  it("style 属性に書体を持つ要素の字を集める", () => {
    expect(sorted(htmlChars(`<p style="font-family:'Zen Old Mincho'">あ</p>`, options))).toBe("あ");
  });

  it("template の中身の字を集める", () => {
    const html = `<h1 class="font-heading"><template>あ</template></h1>`;
    expect(sorted(htmlChars(html, options))).toBe("あ");
  });

  it("書体を当てる要素の外の script も、U+2000 から上の字を集める", () => {
    expect(sorted(htmlChars(`<script>"あ"</script><p>い</p>`, options))).toBe("あ");
  });

  it("script は U+2000 から上の字だけを集める", () => {
    const html = `<div class="font-heading"><script>const a="Aあ…"</script>う</div>`;
    expect(sorted(htmlChars(html, options))).toBe("…あう");
  });

  it("style の字は集めない", () => {
    expect(sorted(htmlChars(`<div class="font-heading"><style>あ</style></div>`, options))).toBe(
      "",
    );
  });

  it("every のとき、全ての要素の字を集める", () => {
    expect(sorted(htmlChars(`${heading("あ")}<p>い</p>`, { ...options, every: true }))).toBe(
      "あい",
    );
  });
});

describe("style の中身", () => {
  it("HTML に埋め込んだ style の中身を取り出す", () => {
    expect(styleTexts(`<style>${RULE}</style><p>a</p>`)).toStrictEqual([RULE]);
  });
});
