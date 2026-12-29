import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { deferFontFaces } from "./defer-font-faces";
import { rehashCss } from "./rehash-css";
import { buildDoneArgs } from "../lib/build-done.logic";
import { present } from "../lib/present.logic";

const BIZ =
  '@font-face{font-family:BIZ UDGothic;src:url(/_astro/biz-a.AAAAAAAA.woff2)format("woff2");unicode-range:U+3042}';
const MONO =
  '@font-face{font-family:Noto Sans Mono;src:url(/_astro/mono.AAAAAAAA.woff2)format("woff2")}';
const RULE = '.font-mono{font-family:"Noto Sans Mono","BIZ UDGothic",monospace}';
const hash8 = (body: string): string =>
  createHash("sha256").update(body).digest("base64url").slice(0, 8);

describe("書体の @font-face を後から読む", () => {
  let dir = "";
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  async function setup(files: Record<string, string>) {
    dir = await mkdtemp(join(tmpdir(), "defer-font-faces-"));
    await mkdir(join(dir, "_astro"), { recursive: true });
    for (const [rel, content] of Object.entries(files)) await writeFile(join(dir, rel), content);
  }

  async function run(rewritten: Set<string>) {
    const args = buildDoneArgs(pathToFileURL(`${dir}/`));
    await present(deferFontFaces("BIZ UDGothic", { rewritten }).hooks["astro:build:done"])(args);
    await present(rehashCss(rewritten).hooks["astro:build:done"])(args);
  }

  const read = (rel: string) => readFile(join(dir, rel), "utf8");

  it("@font-face を別の CSS へ移し、読み込みの後と noscript の link を足す", async () => {
    await setup({
      "index.html": '<head><link rel="stylesheet" href="/_astro/Site.AAAAAAAA.css"></head>',
      "other.html": "<head></head>",
      "_astro/Site.AAAAAAAA.css": MONO + BIZ + RULE,
    });

    await run(new Set());

    const deferred = `biz-udgothic.${hash8(BIZ)}.css`;
    const kept = `Site.${hash8(MONO + RULE)}.css`;
    expect((await readdir(join(dir, "_astro"))).sort()).toStrictEqual([kept, deferred].sort());
    expect(await read(`_astro/${kept}`)).toBe(MONO + RULE);
    expect(await read(`_astro/${deferred}`)).toBe(BIZ);

    const html = await read("index.html");
    expect(html).toContain(`<link rel="stylesheet" href="/_astro/${kept}">`);
    expect(html).toContain(
      `<noscript><link rel="stylesheet" href="/_astro/${deferred}"></noscript>`,
    );
    expect(html).toContain(`addEventListener("load"`);
    expect(html).toContain(`l.href="/_astro/${deferred}"`);
    expect(await read("other.html")).toBe("<head></head>");
  });

  it.each([
    ["対象の @font-face が無い", "<head></head>", MONO, "@font-face が CSS に見つからない"],
    ["CSS を参照する HTML が無い", "<head></head>", BIZ, "参照する HTML が無い"],
    ["HTML に </head> が無い", '<link href="/_astro/Site.AAAAAAAA.css">', BIZ, "</head> が無い"],
  ])("%sときはビルドを止める", async (_name, html, css, message) => {
    await setup({ "index.html": html, "_astro/Site.AAAAAAAA.css": css });

    await expect(run(new Set())).rejects.toThrow(message);
  });
});
