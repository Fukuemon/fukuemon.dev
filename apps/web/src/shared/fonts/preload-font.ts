import { readFile, stat, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import { escapeRegExp, parseFaces } from "./font-rules";
import { inside } from "./subset-fonts";
import { styleTexts } from "./used-chars";
import { present } from "../lib/present.logic";

const STYLESHEET_LINK = /<link\b[^>]*\brel\s*=\s*["']?stylesheet\b[^>]*>/gi;
const HREF = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;

/**
 * トップの HTML の `</head>` の前に、指定した書体の分割を先に読み込む `<link rel="preload">` を 1 つ入れる。
 * URL はトップの HTML が読む CSS の `@font-face` から取るので、分割と CSS の名前を付け直す処理の後に実行する。
 * 分割が 1 つに定まらない、分割のファイルが出力に無い、`</head>` が無いときは、ビルドを止める。
 * @param family 分割の `@font-face` の font-family
 * @param name 分割の woff2 のファイル名から、hash と拡張子を除いた部分
 */
export function preloadFont(family: string, name: string): AstroIntegration {
  return {
    name: "preload-font",
    hooks: {
      "astro:build:done": async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const page = join(root, "index.html");
        const html = await readFile(page, "utf8");
        if (!html.includes("</head>"))
          throw new Error(`index.html: </head> が無いので、${name} の preload を入れられない`);
        const url = await findFaceUrl(root, html, family, name);
        const link = `<link rel="preload" as="font" type="font/woff2" href="${url}" crossorigin>`;
        await writeFile(
          page,
          html.replace("</head>", () => `${link}</head>`),
        );
        logger.info(`preload-font: ${url}`);
      },
    },
  };
}

/** HTML が読む CSS の `@font-face` から、名前の一致する woff2 の URL を 1 つ返す */
async function findFaceUrl(
  root: string,
  html: string,
  family: string,
  name: string,
): Promise<string> {
  const sheets = [...styleTexts(html)];
  for (const [link] of html.matchAll(STYLESHEET_LINK)) {
    const match = HREF.exec(link);
    const href = match?.[1] ?? match?.[2] ?? match?.[3];
    if (href === undefined || !href.startsWith("/") || href.startsWith("//")) continue;
    sheets.push(await readFile(inside(root, href), "utf8"));
  }
  const named = new RegExp(`^${escapeRegExp(name)}\\.[\\w-]{8}\\.woff2$`);
  const urls = [
    ...new Set(
      sheets
        .flatMap((css) => parseFaces(css, family))
        .map((face) => face.url)
        .filter((url) => named.test(basename(url))),
    ),
  ];
  if (urls.length !== 1)
    throw new Error(
      `index.html: preload する ${family} の ${name} の分割が 1 つに定まらない（${urls.length} 件: ${urls.join(", ")}）`,
    );
  const url = present(urls[0]);
  if (!(await stat(inside(root, url)).catch(() => undefined))?.isFile())
    throw new Error(`${url}: preload するファイルが出力に無い`);
  return url;
}
