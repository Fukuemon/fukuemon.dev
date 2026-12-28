import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { preloadFont } from "./preload-font";
import { rehashCss } from "./rehash-css";
import { subsetFonts } from "./subset-fonts";
import { buildDoneArgs } from "../lib/build-done.logic";
import { present } from "../lib/present.logic";

vi.mock("subset-font", () => ({
  default: vi.fn(async (_src: Uint8Array, text: string) => Buffer.from(`subset:${text}`)),
}));

const NAME = "zen-old-mincho-latin-600-normal";
const face = (file: string): string =>
  `@font-face{font-family:Zen Old Mincho;font-weight:600;src:url(/_astro/${file})format("woff2");unicode-range:U+0000-00FF}`;
const page = (body = ""): string =>
  `<html><head><link rel="stylesheet" href="/_astro/site.AAAAAAAA.css"></head><body>${body}</body></html>`;

describe("書体の preload", () => {
  let dir = "";
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  async function setup(files: Record<string, string>) {
    dir = await mkdtemp(join(tmpdir(), "preload-font-"));
    for (const [rel, content] of Object.entries(files)) {
      const abs = join(dir, rel);
      await mkdir(join(abs, ".."), { recursive: true });
      await writeFile(abs, content);
    }
  }

  const args = () => buildDoneArgs(pathToFileURL(`${dir}/`));
  const run = async () => {
    await present(preloadFont("Zen Old Mincho", NAME).hooks["astro:build:done"])(args());
  };
  const read = (rel: string) => readFile(join(dir, rel), "utf8");

  it("分割と CSS の名前を付け直した後の URL を、トップの HTML にだけ入れる", async () => {
    const heading = page('<h1 class="heading">Fukuemon</h1>');
    await setup({
      "index.html": heading,
      "articles/a/index.html": heading,
      "_astro/site.AAAAAAAA.css": `${face(`${NAME}.AAAAAAAA.woff2`)}.heading{font-family:"Zen Old Mincho",serif}`,
      [`_astro/${NAME}.AAAAAAAA.woff2`]: "latin",
    });

    const rewritten = new Set<string>();
    await present(subsetFonts("Zen Old Mincho", { rewritten }).hooks["astro:build:done"])(args());
    await present(rehashCss(rewritten).hooks["astro:build:done"])(args());
    const article = await read("articles/a/index.html");
    await run();

    const font = present(
      (await readdir(join(dir, "_astro"))).find((file) => file.endsWith(".woff2")),
    );
    const html = await read("index.html");
    expect({
      renamed: font !== `${NAME}.AAAAAAAA.woff2`,
      preloads: html.match(/<link rel="preload"[^>]*><\/head>/g),
      preloadCount: html.match(/rel="preload"/g)?.length,
      article: await read("articles/a/index.html"),
    }).toStrictEqual({
      renamed: true,
      preloads: [
        `<link rel="preload" as="font" type="font/woff2" href="/_astro/${font}" crossorigin></head>`,
      ],
      preloadCount: 1,
      article,
    });
  });

  it.each([
    { kind: "href の無い stylesheet", link: '<link rel="stylesheet">' },
    { kind: "外部の URL", link: '<link rel="stylesheet" href="https://example.com/a.css">' },
    { kind: "// で始まる URL", link: '<link rel="stylesheet" href="//example.com/a.css">' },
  ])("$kind のリンクがあっても、出力の CSS から preload を 1 つ入れる", async ({ link }) => {
    await setup({
      "index.html": page().replace("<head>", `<head>${link}`),
      "_astro/site.AAAAAAAA.css": face(`${NAME}.BBBBBBBB.woff2`),
      [`_astro/${NAME}.BBBBBBBB.woff2`]: "latin",
    });
    await run();
    expect((await read("index.html")).match(/<link rel="preload"[^>]*>/g)).toStrictEqual([
      `<link rel="preload" as="font" type="font/woff2" href="/_astro/${NAME}.BBBBBBBB.woff2" crossorigin>`,
    ]);
  });

  it("HTML に埋め込まれた style の @font-face からも URL を取る", async () => {
    await setup({
      "index.html": `<html><head><style>${face(`${NAME}.BBBBBBBB.woff2`)}</style></head></html>`,
      [`_astro/${NAME}.BBBBBBBB.woff2`]: "latin",
    });
    await run();
    expect(await read("index.html")).toContain(`href="/_astro/${NAME}.BBBBBBBB.woff2"`);
  });

  it.each([
    {
      reason: "分割が見つからない",
      html: page(),
      css: face("zen-old-mincho-latin-ext-600-normal.BBBBBBBB.woff2"),
      message: "1 つに定まらない（0 件",
    },
    {
      reason: "分割が 2 つ以上見つかる",
      html: page(),
      css: face(`${NAME}.BBBBBBBB.woff2`) + face(`${NAME}.CCCCCCCC.woff2`),
      message: "1 つに定まらない（2 件",
    },
    {
      reason: "分割のファイルが出力に無い",
      html: page(),
      css: face(`${NAME}.DDDDDDDD.woff2`),
      message: "出力に無い",
    },
    {
      reason: "</head> が無い",
      html: '<link rel="stylesheet" href="/_astro/site.AAAAAAAA.css">',
      css: face(`${NAME}.BBBBBBBB.woff2`),
      message: "</head> が無い",
    },
  ])("$reason ときはビルドを止め、HTML を変えない", async ({ html, css, message }) => {
    await setup({
      "index.html": html,
      "_astro/site.AAAAAAAA.css": css,
      [`_astro/${NAME}.BBBBBBBB.woff2`]: "b",
      [`_astro/${NAME}.CCCCCCCC.woff2`]: "c",
    });
    const expectedError: unknown = expect.stringContaining(message);
    const error = await run().then(
      () => "",
      (cause: unknown) => String(cause),
    );
    expect({ error, html: await read("index.html") }).toStrictEqual({
      error: expectedError,
      html,
    });
  });
});
