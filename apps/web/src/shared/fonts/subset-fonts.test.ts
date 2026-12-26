import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hashedUrl, subsetFonts } from "./subset-fonts";
import { buildDoneArgs } from "../lib/build-done.logic";
import { present } from "../lib/present.logic";

const subsetFont = vi.hoisted(() =>
  vi.fn(async (_src: Uint8Array, text: string) => Buffer.from(`subset:${text}`)),
);
vi.mock("subset-font", () => ({ default: subsetFont }));

const FAMILY = "Zen Old Mincho";
const RULE = `.font-heading{font-family:"Zen Old Mincho", sans-serif}`;
const heading = (text: string) => `<h1 class="font-heading">${text}</h1>`;

const containing = (text: string): unknown => expect.stringContaining(text);

describe("名前の付け直し", () => {
  it("Vite の hash を中身の hash に差し替える", () => {
    const url = hashedUrl(
      "/_astro/zen-old-mincho-2-400-normal.BODdGfVy.woff2",
      new Uint8Array([1, 2, 3]),
    );
    expect(url).toMatch(/^\/_astro\/zen-old-mincho-2-400-normal\.[\w-]{8}\.woff2$/);
    expect(url).not.toContain("BODdGfVy");
  });

  it("中身が変われば名前も変わる", () => {
    const url = "/_astro/a.BODdGfVy.woff2";
    expect(hashedUrl(url, new Uint8Array([1]))).not.toBe(hashedUrl(url, new Uint8Array([2])));
  });
});

describe("ビルド後の作り直し", () => {
  let dir = "";
  const warn = vi.fn();
  afterEach(async () => {
    subsetFont.mockClear();
    warn.mockClear();
    await rm(dir, { recursive: true, force: true });
  });

  const face = (name: string, range: string) =>
    `@font-face{font-family:Zen Old Mincho;src:url(/_astro/${name}.AAAAAAAA.woff2)format("woff2");unicode-range:${range}}`;

  type Build = {
    html?: string;
    css?: string;
    rule?: string;
    js?: string;
    pageCss?: string;
    extraFile?: string;
    options?: Parameters<typeof subsetFonts>[1];
  };

  async function build({
    html = "",
    css = "",
    rule = RULE,
    js = "",
    pageCss = "",
    extraFile = "",
    options,
  }: Build) {
    dir = await mkdtemp(join(tmpdir(), "subset-fonts-"));
    await mkdir(join(dir, "_astro"));
    await writeFile(join(dir, "index.html"), html);
    await writeFile(join(dir, "_astro/site.css"), css + rule);
    await writeFile(join(dir, "_astro/page.css"), pageCss);
    await writeFile(join(dir, "_astro/app.js"), js);
    await writeFile(join(dir, "_astro/a.AAAAAAAA.woff2"), "a");
    await writeFile(join(dir, "_astro/b.AAAAAAAA.woff2"), "b");
    if (extraFile !== "") await writeFile(join(dir, "_astro", extraFile), "x");
    const hook = present(subsetFonts(FAMILY, options).hooks["astro:build:done"]);
    await hook(buildDoneArgs(pathToFileURL(`${dir}/`), { warn }));
  }

  const texts = () => subsetFont.mock.calls.map(([, text]) => text);
  const renamed = hashedUrl("/_astro/a.AAAAAAAA.woff2", Buffer.from("subset:あ")).replace(
    "/_astro/",
    "",
  );
  const both = face("a", "U+3042") + face("b", "U+3044");

  it("使う字を含む分割だけを、使う字で作り直す", async () => {
    await build({ html: heading("あ"), css: both });

    expect(texts()).toStrictEqual(["あ"]);
  });

  it("作り直した分割を、中身の hash の名前で置く", async () => {
    await build({ html: heading("あ"), css: both });

    expect((await readdir(join(dir, "_astro"))).sort()).toStrictEqual(
      ["app.js", "page.css", "site.css", renamed].sort(),
    );
  });

  it("CSS の参照を、作り直した名前に差し替える", async () => {
    await build({ html: heading("あ"), css: both });

    const next = face("a", "U+3042").replace("a.AAAAAAAA.woff2", renamed);
    expect(await readFile(join(dir, "_astro/site.css"), "utf8")).toBe(next + RULE);
  });

  it("HTML に埋め込んだ style の content の字も使う", async () => {
    await build({
      html: `<style>.x::before{content:"い"}</style>${heading("あ")}`,
      css: both,
    });

    expect(texts()).toStrictEqual(["あ", "い"]);
  });

  it("末尾が同じだけの別の URL は、書き換えない", async () => {
    const other = ".x{src:url(/other/_astro/a.AAAAAAAA.woff2)}";
    await build({ html: heading("あ"), css: face("a", "U+3042"), pageCss: other });

    expect(await readFile(join(dir, "_astro/page.css"), "utf8")).toBe(other);
  });

  it("複数の CSS に同じ分割があっても、1 回だけ作り直す", async () => {
    await build({ html: heading("あ"), css: face("a", "U+3042"), pageCss: face("a", "U+3042") });

    expect(subsetFont).toHaveBeenCalledTimes(1);
  });

  it("JS は U+2000 から上の字だけを使う字に数える", async () => {
    await build({ html: "<p></p>", css: face("a", "U+0041,U+3042"), js: 'const a="Aあ"' });

    expect(texts()).toStrictEqual(["あ"]);
  });

  it("ワイルドカードの分割にも、使う字を渡す", async () => {
    await build({ html: heading("Aあ—"), css: face("a", "U+??,U+2000-206F") });

    expect(texts()).toStrictEqual(["A—"]);
  });

  const state = async () => ({
    site: await readFile(join(dir, "_astro/site.css"), "utf8"),
    files: (await readdir(join(dir, "_astro"))).sort(),
    subsets: subsetFont.mock.calls.length,
  });

  it("使う字の無い分割は、@font-face を CSS から削除し、ファイルも削除する", async () => {
    await build({ html: heading("あ"), css: both });

    expect(await state()).toStrictEqual({
      site: face("a", "U+3042").replace("a.AAAAAAAA.woff2", renamed) + RULE,
      files: ["app.js", "page.css", "site.css", renamed].sort(),
      subsets: 1,
    });
  });

  it("使う字の無い分割の @font-face を削除するときは、@font-face が指す woff のファイルも削除する", async () => {
    const withWoff = face("b", "U+3044").replace(
      'format("woff2")',
      'format("woff2"),url("/_astro/b.BBBBBBBB.woff")format("woff")',
    );
    await build({
      html: heading("あ"),
      css: face("a", "U+3042") + withWoff,
      extraFile: "b.BBBBBBBB.woff",
    });

    expect((await state()).files).toStrictEqual(["app.js", "page.css", "site.css", renamed].sort());
  });

  it("使う字の無い分割の @font-face は、どの CSS からも削除する", async () => {
    await build({ html: heading("あ"), css: both, pageCss: face("b", "U+3044") });

    expect(await readFile(join(dir, "_astro/page.css"), "utf8")).toBe("");
  });

  it("引用符で囲んだ URL の @font-face も削除する", async () => {
    const quoted = face("b", "U+3044").replace(
      "url(/_astro/b.AAAAAAAA.woff2)",
      'url("/_astro/b.AAAAAAAA.woff2")',
    );
    await build({ html: heading("あ"), css: face("a", "U+3042") + quoted });

    expect((await state()).site).toBe(
      face("a", "U+3042").replace("a.AAAAAAAA.woff2", renamed) + RULE,
    );
  });

  it("rebuild が false のときは、使う字のある分割を作り直さず、使う字の無い分割の @font-face だけを削除する", async () => {
    await build({ html: heading("あ"), css: both, options: { rebuild: false } });

    expect(await state()).toStrictEqual({
      site: face("a", "U+3042") + RULE,
      files: ["a.AAAAAAAA.woff2", "app.js", "page.css", "site.css"],
      subsets: 0,
    });
  });

  it.each([
    ["/_astro/a.AAAAAAAA.woff2", "残した @font-face も指している", false],
    ["/_astro/a.AAAAAAAA.woff2", "残した @font-face も指している", true],
    ["/_astro/./a.AAAAAAAA.woff2", "残した @font-face も指している", false],
    ["/_astro/missing.woff", "出力に無い", false],
  ])(
    "削除する @font-face の src の %s を削除できないときは、作り直しも書き換えもせずにビルドを止める（%s、rebuild: %s）",
    async (url, message, rebuild) => {
      const shared = face("b", "U+3044").replace(
        'format("woff2")',
        `format("woff2"),url(${url})format("woff")`,
      );
      const css = face("a", "U+3042") + shared;

      const error = await build({ html: heading("あ"), css, options: { rebuild } }).catch(
        (e: Error) => e.message,
      );

      expect({ error, ...(await state()) }).toStrictEqual({
        error: containing(message),
        site: css + RULE,
        files: ["a.AAAAAAAA.woff2", "app.js", "b.AAAAAAAA.woff2", "page.css", "site.css"],
        subsets: 0,
      });
    },
  );

  it("削除する @font-face の src のうち、woff2 と woff でないファイルは削除しない", async () => {
    const svg = face("b", "U+3044").replace(
      'format("woff2")',
      'format("woff2"),url(/_astro/b.svg)format("svg")',
    );
    await build({ html: heading("あ"), css: face("a", "U+3042") + svg, extraFile: "b.svg" });

    expect((await state()).files).toStrictEqual(
      ["app.js", "b.svg", "page.css", "site.css", renamed].sort(),
    );
  });

  it("rebuild が false のときは、要素を特定できなくても警告しない", async () => {
    await build({
      html: heading("あ"),
      css: face("a", "U+3042"),
      rule: `h2{font-family:"Zen Old Mincho"}`,
      options: { rebuild: false },
    });

    expect(warn).not.toHaveBeenCalled();
  });

  it("rebuild が false のときは、名前に hash の無いファイルでもビルドを止めない", async () => {
    const odd = face("a", "U+3042").replace("a.AAAAAAAA.woff2", "odd.woff2");
    await build({
      html: heading("あ"),
      css: odd,
      extraFile: "odd.woff2",
      options: { rebuild: false },
    });

    expect(await readFile(join(dir, "_astro/site.css"), "utf8")).toBe(odd + RULE);
  });

  it("書き換えた CSS のパスだけを rewritten に記録し、未変更の CSS は記録しない", async () => {
    const rewritten = new Set<string>();
    await build({
      html: heading("あ"),
      css: both,
      pageCss: ".untouched{color:red}",
      options: { rewritten },
    });

    expect([...rewritten]).toStrictEqual([join(dir, "_astro/site.css")]);
  });

  it("書体を当てない要素の字では、分割を作り直さない", async () => {
    await build({ html: `${heading("あ")}<p>い</p>`, css: both });

    expect(texts()).toStrictEqual(["あ"]);
  });

  it("HTML に埋め込んだ style の規則で書体を当てる要素の字も使う", async () => {
    await build({ html: `<style>${RULE}</style>${heading("あ")}`, css: both, rule: "" });

    expect(texts()).toStrictEqual(["あ"]);
  });

  it("CSS の content に書いた字も使う", async () => {
    await build({ html: heading("あ"), css: both, rule: `${RULE}.x::before{content:"い"}` });

    expect(texts()).toStrictEqual(["あ", "い"]);
  });

  it("書体を当てる要素を特定できないときは、全ての HTML の字を使う", async () => {
    await build({
      html: `${heading("あ")}<p>い</p>`,
      css: face("a", "U+3042,U+3044"),
      rule: `h2{font-family:"Zen Old Mincho"}`,
    });

    expect(texts()).toStrictEqual(["あい"]);
  });

  it("書体を当てる要素を特定できないとき、警告を 1 回だけ出す", async () => {
    await build({
      html: heading("あ"),
      css: face("a", "U+3042"),
      rule: `h2{font-family:"Zen Old Mincho"}`,
      pageCss: `h2{font-family:"Zen Old Mincho"}`,
    });

    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("対象の書体の @font-face が CSS にないとき、ビルドを止める", async () => {
    await expect(build({ html: heading("あ") })).rejects.toThrow("@font-face");
  });

  it("書体を当てる規則が CSS にないとき、ビルドを止める", async () => {
    await expect(build({ html: heading("あ"), css: both, rule: "" })).rejects.toThrow("規則");
  });

  it("名前の hash を差し替えられないとき、ビルドを止める", async () => {
    const odd = face("a", "U+3042").replace("a.AAAAAAAA.woff2", "odd.woff2");
    await expect(build({ html: heading("あ"), css: odd, extraFile: "odd.woff2" })).rejects.toThrow(
      "差し替えられない",
    );
  });

  it("書体のファイルの URL が出力の外を指すとき、ビルドを止める", async () => {
    const outside = face("a", "U+3042").replace("/_astro/a.AAAAAAAA.woff2", "/../x.AAAAAAAA.woff2");
    await expect(build({ html: heading("あ"), css: outside })).rejects.toThrow("の外を指している");
  });

  it.each([
    ["woff2", false],
    ["woff2", true],
    ["woff", false],
    ["woff", true],
  ])(
    "使う字の無い分割の %s の URL が出力の外を指すときは、作り直しも書き換えもせずにビルドを止める（rebuild: %s）",
    async (format, rebuild) => {
      const outside =
        format === "woff2"
          ? face("b", "U+3044").replace("/_astro/b.AAAAAAAA.woff2", "/../x.AAAAAAAA.woff2")
          : face("b", "U+3044").replace(
              'format("woff2")',
              'format("woff2"),url(/../x.woff)format("woff")',
            );
      const css = face("a", "U+3042") + outside;

      const error = await build({ html: heading("あ"), css, options: { rebuild } }).catch(
        (e: Error) => e.message,
      );

      expect({ error, ...(await state()) }).toStrictEqual({
        error: containing("の外を指している"),
        site: css + RULE,
        files: ["a.AAAAAAAA.woff2", "app.js", "b.AAAAAAAA.woff2", "page.css", "site.css"],
        subsets: 0,
      });
    },
  );

  it.each([
    ["相対パス", "_astro/a.AAAAAAAA.woff2"],
    ["プロトコル相対", "//cdn.example.com/a.AAAAAAAA.woff2"],
  ])(
    "書体のファイルの URL が / で始まる絶対パスでないとき（%s）、ビルドを止める",
    async (_, url) => {
      const bad = face("a", "U+3042").replace("/_astro/a.AAAAAAAA.woff2", url);
      await expect(build({ html: heading("あ"), css: bad })).rejects.toThrow("の外を指している");
    },
  );
});
