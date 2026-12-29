import { readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import { escapeRegExp } from "./font-rules";
import { contentHash, listFiles } from "./subset-fonts";

/**
 * 指定の書体の @font-face を、レンダリングを妨げる CSS から別の CSS へ移し、ページの読み込みの後に足す。
 * 対象は、移す前の CSS を参照する HTML である。JavaScript が無効のときは、`noscript` の `<link>` で最初から読む。
 * 移した CSS のファイル名は中身の hash を含む。
 * 書き換えた CSS を読むので subsetFonts の後に、書き換えた CSS の名前を付け直す rehashCss の前に置く
 * @param options.rewritten 書き換えた CSS の絶対パスを記録する集合。rehashCss に渡すものと同じにする
 */
export function deferFontFaces(
  family: string,
  { rewritten }: { rewritten: Set<string> },
): AstroIntegration {
  const named = new RegExp(`font-family:\\s*["']?${escapeRegExp(family)}["']?\\s*[;}]`, "i");
  return {
    name: `defer-font-faces:${family}`,
    hooks: {
      "astro:build:done": async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const files = await listFiles(root);
        const faces = new Set<string>();
        const sources: string[] = [];
        for (const file of files.filter((f) => f.endsWith(".css"))) {
          const css = await readFile(file, "utf8");
          const next = css.replace(/@font-face\s*\{[^}]*\}/g, (rule) => {
            if (!named.test(rule)) return rule;
            faces.add(rule);
            return "";
          });
          if (next === css) continue;
          await writeFile(file, next);
          rewritten.add(file);
          sources.push(basename(file));
        }
        if (faces.size === 0)
          throw new Error(`${family}: 後から読む @font-face が CSS に見つからない`);

        const body = [...faces].join("");
        const slug = family.toLowerCase().replace(/[^a-z0-9]+/g, "-");
        const name = `${slug}.${contentHash(new TextEncoder().encode(body))}.css`;
        await writeFile(join(root, "_astro", name), body);

        const link = `<link rel="stylesheet" href="/_astro/${name}">`;
        const tags =
          `<script>addEventListener("load",()=>{const l=document.createElement("link");` +
          `l.rel="stylesheet";l.href="/_astro/${name}";document.head.append(l)})</script>` +
          `<noscript>${link}</noscript>`;
        let pages = 0;
        for (const file of files.filter((f) => f.endsWith(".html"))) {
          const html = await readFile(file, "utf8");
          if (!sources.some((source) => html.includes(`/_astro/${source}`))) continue;
          if (!html.includes("</head>")) throw new Error(`${file}: </head> が無い`);
          await writeFile(
            file,
            html.replace("</head>", () => `${tags}</head>`),
          );
          pages++;
        }
        if (pages === 0) throw new Error(`${family}: @font-face を持つ CSS を参照する HTML が無い`);
        logger.info(`${family}: ${faces.size} faces deferred on ${pages} pages`);
      },
    },
  };
}
