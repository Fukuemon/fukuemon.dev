import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hashedCssUrl, rehashCss } from "./rehash-css";
import { subsetFonts } from "./subset-fonts";
import { buildDoneArgs } from "../lib/build-done.logic";
import { present } from "../lib/present.logic";

const subsetFont = vi.hoisted(() =>
  vi.fn(async (_src: Uint8Array, text: string) => Buffer.from(`subset:${text}`)),
);
vi.mock("subset-font", () => ({ default: subsetFont }));

const sha256Hash8 = (body: string | Uint8Array): string =>
  createHash("sha256").update(body).digest("base64url").slice(0, 8);

const cssHrefUrls = (html: string): string[] =>
  [...html.matchAll(/href\s*=\s*(?:"([^"]+\.css)"|'([^']+\.css)'|([^\s>]+\.css))/gi)].map(
    (m) => m[1] ?? m[2] ?? m[3] ?? "",
  );

const astroNames = (files: Readonly<Record<string, string>>): string[] =>
  Object.keys(files)
    .filter((rel) => rel.startsWith("_astro/"))
    .map((rel) => rel.slice("_astro/".length))
    .sort();

describe("CSS 名前の付け直し", () => {
  it("Vite の hash を中身の SHA-256 先頭 8 文字に差し替える", () => {
    const body = new TextEncoder().encode("body{color:red}");
    const url = hashedCssUrl("/_astro/SiteLayout.CMiJTser.css", body);
    expect(url).toBe(`/_astro/SiteLayout.${sha256Hash8(body)}.css`);
    expect(url).not.toContain("CMiJTser");
  });

  it("中身が変われば名前も変わり、同じ中身なら同じ名前になる", () => {
    const url = "/_astro/SiteLayout.AAAAAAAA.css";
    const first = hashedCssUrl(url, new TextEncoder().encode("a"));
    const second = hashedCssUrl(url, new TextEncoder().encode("a"));
    const changed = hashedCssUrl(url, new TextEncoder().encode("b"));
    expect(first).toBe(second);
    expect(first).not.toBe(changed);
  });
});

describe("ビルド後の CSS リハッシュ", () => {
  let dir = "";
  afterEach(async () => {
    subsetFont.mockClear();
    await rm(dir, { recursive: true, force: true });
  });

  async function setup(files: Record<string, string>) {
    dir = await mkdtemp(join(tmpdir(), "rehash-css-"));
    for (const [rel, content] of Object.entries(files)) {
      const abs = join(dir, rel);
      await mkdir(join(abs, ".."), { recursive: true });
      await writeFile(abs, content);
    }
  }

  async function runRehash(targets: ReadonlySet<string>) {
    const hook = present(rehashCss(targets).hooks["astro:build:done"]);
    await hook(buildDoneArgs(pathToFileURL(`${dir}/`)));
  }

  it("書き換えた CSS の名前を中身の hash に付け直し、HTML の参照を差し替えて旧ファイルを消す", async () => {
    const cssBody = ".title{font-family:Zen Old Mincho}";
    const expectedHash = sha256Hash8(cssBody);
    const expectedUrl = `/_astro/SiteLayout.${expectedHash}.css`;
    await setup({
      "index.html":
        '<link rel="stylesheet" href="/_astro/SiteLayout.AAAAAAAA.css"><link rel="stylesheet" href="/_astro/ec.q6u7n.css">',
      "articles/a/index.html":
        '<link rel="stylesheet" href="/_astro/SiteLayout.AAAAAAAA.css"><link rel="stylesheet" href="/_astro/index.BBBBBBBB.css">',
      "_astro/SiteLayout.AAAAAAAA.css": cssBody,
      "_astro/index.BBBBBBBB.css": ".untouched{}",
      "_astro/ec.q6u7n.css": ".ec{}",
    });

    await runRehash(new Set([join(dir, "_astro/SiteLayout.AAAAAAAA.css")]));

    const astroFiles = (await readdir(join(dir, "_astro"))).sort();
    expect(astroFiles).toStrictEqual(
      [`SiteLayout.${expectedHash}.css`, "ec.q6u7n.css", "index.BBBBBBBB.css"].sort(),
    );

    const renamedBody = await readFile(join(dir, `_astro/SiteLayout.${expectedHash}.css`), "utf8");
    expect(renamedBody).toBe(cssBody);
    expect(expectedHash).toBe(sha256Hash8(renamedBody));

    for (const htmlRel of ["index.html", "articles/a/index.html"]) {
      const html = await readFile(join(dir, htmlRel), "utf8");
      const urls = cssHrefUrls(html);
      expect(urls).toContain(expectedUrl);
      expect(urls).not.toContain("/_astro/SiteLayout.AAAAAAAA.css");
      for (const url of urls) {
        expect((await stat(join(dir, url.slice(1)))).isFile()).toBe(true);
      }
    }
  });

  it("2 つの書体の subsetFonts が終わった後に 1 回だけ CSS の名前を付け直せる", async () => {
    const minchoA =
      '@font-face{font-family:Zen Old Mincho;src:url(/_astro/mincho-a.AAAAAAAA.woff2)format("woff2");unicode-range:U+3042}';
    const minchoB =
      '@font-face{font-family:Zen Old Mincho;src:url(/_astro/mincho-b.AAAAAAAA.woff2)format("woff2");unicode-range:U+3044}';
    const bizA =
      '@font-face{font-family:BIZ UDGothic;src:url(/_astro/biz-a.AAAAAAAA.woff2)format("woff2");unicode-range:U+3042}';
    const bizB =
      '@font-face{font-family:BIZ UDGothic;src:url(/_astro/biz-b.AAAAAAAA.woff2)format("woff2");unicode-range:U+3044}';
    const rules =
      '.font-heading{font-family:"Zen Old Mincho",sans-serif}.font-mono{font-family:"BIZ UDGothic",monospace}';

    await setup({
      "index.html":
        '<link rel="stylesheet" href="/_astro/SiteLayout.AAAAAAAA.css"><link rel="stylesheet" href="/_astro/ec.q6u7n.css"><h1 class="font-heading">あ</h1><code class="font-mono">あ</code>',
      "_astro/SiteLayout.AAAAAAAA.css": minchoA + minchoB + bizA + bizB + rules,
      "_astro/ec.q6u7n.css": ".ec{}",
      "_astro/mincho-a.AAAAAAAA.woff2": "m-a",
      "_astro/mincho-b.AAAAAAAA.woff2": "m-b",
      "_astro/biz-a.AAAAAAAA.woff2": "b-a",
      "_astro/biz-b.AAAAAAAA.woff2": "b-b",
    });

    const rewritten = new Set<string>();
    const args = buildDoneArgs(pathToFileURL(`${dir}/`));
    await present(subsetFonts("Zen Old Mincho", { rewritten }).hooks["astro:build:done"])(args);
    await present(
      subsetFonts("BIZ UDGothic", { rebuild: false, rewritten }).hooks["astro:build:done"],
    )(args);
    await present(rehashCss(rewritten).hooks["astro:build:done"])(args);

    expect(rewritten.size).toBe(1);
    const astroFiles = await readdir(join(dir, "_astro"));
    const siteCssName = present(
      astroFiles.find((f) => f.startsWith("SiteLayout.") && f.endsWith(".css")),
    );
    expect(siteCssName).not.toBe("SiteLayout.AAAAAAAA.css");
    expect(astroFiles).toContain("ec.q6u7n.css");

    const cssBody = await readFile(join(dir, "_astro", siteCssName));
    expect(siteCssName).toBe(`SiteLayout.${sha256Hash8(cssBody)}.css`);

    const html = await readFile(join(dir, "index.html"), "utf8");
    const urls = cssHrefUrls(html);
    expect(urls).toStrictEqual([`/_astro/${siteCssName}`, "/_astro/ec.q6u7n.css"]);
    for (const url of urls) {
      expect((await stat(join(dir, url.slice(1)))).isFile()).toBe(true);
    }
  });

  it("単一引用符と引用符無しの href も差し替え、類似 URL は書き換えない", async () => {
    const cssBody = "body{margin:0}";
    const expectedUrl = `/_astro/SiteLayout.${sha256Hash8(cssBody)}.css`;
    await setup({
      "index.html":
        "<link rel='stylesheet' href='/_astro/SiteLayout.AAAAAAAA.css'>" +
        "<link rel=preload as=style href=/_astro/SiteLayout.AAAAAAAA.css>" +
        '<link rel="stylesheet" href="/_astro/SiteLayout.AAAAAAAA.css.map">',
      "_astro/SiteLayout.AAAAAAAA.css": cssBody,
      "_astro/other.css": "/* /_astro/SiteLayout.AAAAAAAA.css.map */",
    });

    await runRehash(new Set([join(dir, "_astro/SiteLayout.AAAAAAAA.css")]));

    const html = await readFile(join(dir, "index.html"), "utf8");
    expect(html).toBe(
      `<link rel='stylesheet' href='${expectedUrl}'>` +
        `<link rel=preload as=style href=${expectedUrl}>` +
        '<link rel="stylesheet" href="/_astro/SiteLayout.AAAAAAAA.css.map">',
    );
  });

  it("対象が空のときは何もしない", async () => {
    await setup({
      "index.html": '<link rel="stylesheet" href="/_astro/SiteLayout.AAAAAAAA.css">',
      "_astro/SiteLayout.AAAAAAAA.css": "body{}",
    });

    await runRehash(new Set());

    expect(await readdir(join(dir, "_astro"))).toStrictEqual(["SiteLayout.AAAAAAAA.css"]);
  });

  it("計算した hash が元のファイル名と同じときは、ファイルを削除せずそのまま残す", async () => {
    const cssBody = "body{color:black}";
    const sameHash = sha256Hash8(cssBody);
    const name = `SiteLayout.${sameHash}.css`;
    await setup({
      "index.html": `<link rel="stylesheet" href="/_astro/${name}">`,
      [`_astro/${name}`]: cssBody,
    });

    await runRehash(new Set([join(dir, "_astro", name)]));

    expect(await readdir(join(dir, "_astro"))).toStrictEqual([name]);
    expect(await readFile(join(dir, "_astro", name), "utf8")).toBe(cssBody);
  });

  it.each([
    ["JS の絶対パス", "_astro/app.js", 'const css = "/_astro/SiteLayout.AAAAAAAA.css";'],
    [
      "JS の先頭スラッシュ無し",
      "_astro/app.js",
      'const deps = ["_astro/SiteLayout.AAAAAAAA.css"];',
    ],
    ["JS の同一ディレクトリ相対パス", "_astro/app.mjs", 'const css = "./SiteLayout.AAAAAAAA.css";'],
    ["ほかの CSS の絶対パス", "_astro/other.css", '@import "/_astro/SiteLayout.AAAAAAAA.css";'],
    [
      "ほかの CSS の同一ディレクトリ相対パス",
      "_astro/other.css",
      '@import "./SiteLayout.AAAAAAAA.css";',
    ],
    [
      "HTML 内の href 以外",
      "extra.html",
      '<script>const u="/_astro/SiteLayout.AAAAAAAA.css"</script>',
    ],
    [
      "&quot; で囲んだ URL",
      "extra.html",
      '<div data-props="{&quot;css&quot;:&quot;/_astro/SiteLayout.AAAAAAAA.css&quot;}"></div>',
    ],
    [
      "origin 付きの URL",
      "extra.html",
      '<meta content="https://example.com/_astro/SiteLayout.AAAAAAAA.css">',
    ],
    ["./ の無い相対パスの @import", "_astro/other.css", '@import "SiteLayout.AAAAAAAA.css";'],
    [
      "_headers の Link",
      "_headers",
      "/*\n  Link: </_astro/SiteLayout.AAAAAAAA.css>; rel=preload; as=style\n",
    ],
    [
      "別のディレクトリの同じ名前",
      "extra.html",
      '<link rel="stylesheet" href="/other/_astro/SiteLayout.AAAAAAAA.css">',
    ],
  ])(
    "古い CSS の URL が残っているとき（%s）、ファイルを書き換えずにビルドを止める",
    async (_, offenderRel, offenderBody) => {
      const indexHtml = '<link rel="stylesheet" href="/_astro/SiteLayout.AAAAAAAA.css">';
      const files = {
        "index.html": indexHtml,
        "_astro/SiteLayout.AAAAAAAA.css": "body{margin:0}",
        [offenderRel]: offenderBody,
      };
      await setup(files);

      await expect(
        runRehash(new Set([join(dir, "_astro/SiteLayout.AAAAAAAA.css")])),
      ).rejects.toThrow("古い CSS の URL");

      expect((await readdir(join(dir, "_astro"))).sort()).toStrictEqual(astroNames(files));
      expect(await readFile(join(dir, "index.html"), "utf8")).toBe(indexHtml);
    },
  );

  it("書き換え対象の CSS 同士が旧 URL を参照しているとき、ビルドを止める", async () => {
    const files = {
      "index.html":
        '<link rel="stylesheet" href="/_astro/a.AAAAAAAA.css"><link rel="stylesheet" href="/_astro/b.BBBBBBBB.css">',
      "_astro/a.AAAAAAAA.css": "body{margin:0}",
      "_astro/b.BBBBBBBB.css": '@import "./a.AAAAAAAA.css";',
    };
    await setup(files);

    await expect(
      runRehash(new Set([join(dir, "_astro/a.AAAAAAAA.css"), join(dir, "_astro/b.BBBBBBBB.css")])),
    ).rejects.toThrow("古い CSS の URL");

    expect((await readdir(join(dir, "_astro"))).sort()).toStrictEqual(astroNames(files));
  });

  it("名前に 8 文字の hash が無い CSS が対象にあるとき、ビルドを止める", async () => {
    await setup({
      "index.html": '<link rel="stylesheet" href="/_astro/site.css">',
      "_astro/site.css": "body{}",
    });

    await expect(runRehash(new Set([join(dir, "_astro/site.css")]))).rejects.toThrow(
      "差し替えられない",
    );
  });

  it("対象が出力の外を指すとき、ビルドを止める", async () => {
    await setup({
      "index.html": "",
    });

    await expect(runRehash(new Set([join(dir, "../outside.AAAAAAAA.css")]))).rejects.toThrow(
      "の外を指している",
    );
  });

  it("対象の CSS が出力に無いとき、ビルドを止める", async () => {
    await setup({
      "index.html": "",
    });

    await expect(runRehash(new Set([join(dir, "_astro/missing.AAAAAAAA.css")]))).rejects.toThrow(
      "出力に無い",
    );
  });
});
