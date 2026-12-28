import { createHash } from "node:crypto";
import { readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import subsetFont from "subset-font";
import {
  escapeRegExp,
  type Face,
  FONT_URL,
  type FontRules,
  inRange,
  parseFaces,
  parseFontRules,
  woff2Of,
} from "./font-rules";
import { styleTexts, usedChars } from "./used-chars";
import { present } from "../lib/present.logic";

const URL_HASH_LENGTH = 8;
const BYTES_PER_KIB = 1024;

/**
 * 和文の書体の分割を、その書体を当てる要素の字だけに作り直し、使う字の無い分割の @font-face を CSS から削除する。
 * 書体を当てる要素は、ビルドした CSS で、その書体を font-family に持つクラスのセレクタから決める。
 * 要素を特定できないときは、字を取りこぼさないように、全ての HTML の字を使う。
 * 使う字のある分割の分け方と unicode-range はそのまま残すので、ページが取得する分割は、作り直す前と変わらない。
 * 使う字の無い分割のファイルは、どのページも取得しない。その @font-face はレンダリングを妨げる CSS の転送量を増やすので、
 * CSS から削除し、@font-face が指すファイルも削除する。
 * 作り直したファイルは中身の hash で名前を付け直す。同じ名前のまま中身を変えると、
 * 長く保存したキャッシュが古い字の集合を返し、新しく使った字が別の書体で描かれる。
 * @param options.rebuild false のときは、使う字のある分割を作り直さず、使う字の無い分割の @font-face を削除するだけにする。
 *   要素を特定できないときの警告も出さない。全ての HTML の字を使っても、削除する分割が減るだけで、残す分割の中身は変わらないためである。
 *   名前の hash を差し替えないので、hash の検査もしない
 * @param options.rewritten 実際に書き換えた CSS の絶対パスを記録する集合。複数の書体の処理の後に CSS の名前を付け直すために使う
 */
export function subsetFonts(
  family: string,
  { rebuild = true, rewritten }: { rebuild?: boolean; rewritten?: Set<string> } = {},
): AstroIntegration {
  return {
    name: `subset-fonts:${family}`,
    hooks: {
      "astro:build:done": async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const files = await listFiles(root);
        const css = files.filter((f) => f.endsWith(".css"));
        const rules = await collectFontRules(files, family);
        if (rules.classes.size === 0 && rules.unresolved.length === 0)
          throw new Error(`${family}: 書体を当てる規則が CSS に見つからない`);
        if (rebuild)
          for (const selector of new Set(rules.unresolved))
            logger.warn(`${family}: ${selector} の要素を特定できないので、全ての HTML の字を使う`);
        const used = await usedChars(files, css, rules, family);
        const chars = [...used];
        const faces = await collectFaces(css, family);
        if (faces.length === 0)
          throw new Error(`${family}: 対象の @font-face が CSS に見つからない`);
        const paths = new Map(faces.map((face) => [face.url, inside(root, face.url)]));
        if (rebuild)
          for (const face of faces)
            if (!HASHED.test(face.url))
              throw new Error(`${face.url}: 名前の hash を差し替えられない`);
        const texts = new Map(
          faces.map((face) => [
            face.url,
            chars.filter((c) => inRange(c.codePointAt(0) ?? 0, face.ranges)).join(""),
          ]),
        );
        const unused = new Set(
          faces.filter((face) => texts.get(face.url) === "").map((f) => f.url),
        );
        // 削除するファイルは、分割の作り直しと CSS の書き換えの前に全て検査する。途中で止まると、出力が書き換えの途中のまま残る。
        const removed = new Set<string>();
        const rewrites: [string, string, string][] = [];
        for (const f of css) {
          const body = await readFile(f, "utf8");
          rewrites.push([f, body, removeFaces(body, unused, removed)]);
        }
        // URL の表記が違っても同じファイルを指すことがあるので、解決したパスで比べる。
        const stalePaths = new Set(
          [...removed].filter((url) => /\.woff2?$/.test(url)).map((url) => inside(root, url)),
        );
        const kept = new Set(
          rewrites.flatMap(([, , next]) =>
            [...next.matchAll(FONT_URL)]
              .map(([, url = ""]) => url)
              .filter((url) => url.startsWith("/") && !url.startsWith("//"))
              .map((url) => resolve(root, `.${url}`)),
          ),
        );
        for (const path of stalePaths) {
          const name = relative(root, path);
          if (kept.has(path))
            throw new Error(
              `${name}: 削除する @font-face のファイルを、残した @font-face も指している`,
            );
          if (!(await stat(path).catch(() => undefined))?.isFile())
            throw new Error(`${name}: 削除する @font-face のファイルが出力に無い`);
        }
        const renames = new Map<string, string>();
        let before = 0;
        let after = 0;
        for (const face of faces) {
          const text = texts.get(face.url) ?? "";
          if (text === "" || !rebuild) continue;
          const path = present(paths.get(face.url));
          const src = await readFile(path);
          const subset = await subsetFont(src, text, { targetFormat: "woff2" });
          const url = hashedUrl(face.url, subset);
          await writeFile(inside(root, url), subset);
          await rm(path);
          renames.set(face.url, url);
          before += src.length;
          after += subset.length;
        }
        for (const [f, body, pruned] of rewrites) {
          let next = pruned;
          for (const [from, to] of renames)
            next = next.replace(urlOf(from), (_, open: string, close: string) => open + to + close);
          if (next !== body) {
            await writeFile(f, next);
            rewritten?.add(f);
          }
        }
        for (const path of stalePaths) await rm(path);
        logger.info(
          rebuild
            ? `${family}: ${renames.size} files, ${kib(before)} KiB -> ${kib(after)} KiB (${used.size} chars), ${unused.size} unused faces removed`
            : `${family}: ${unused.size} unused faces removed (${used.size} chars)`,
        );
      },
    },
  };
}

/** woff2 の URL が `urls` にある @font-face を、CSS から削除する。削除した @font-face の src の URL を `removed` に足す */
function removeFaces(css: string, urls: ReadonlySet<string>, removed: Set<string>): string {
  if (urls.size === 0) return css;
  return css.replace(/@font-face\s*\{([^}]*)\}/g, (rule, body: string) => {
    const url = woff2Of(body);
    if (url === undefined || !urls.has(url)) return rule;
    for (const [, src = ""] of body.matchAll(FONT_URL)) removed.add(src);
    return "";
  });
}

/** Vite の付けた hash を含む woff2 の名前の末尾 */
const HASHED = /\.[\w-]{8}\.woff2$/;

/** .css と、HTML に埋め込まれた style の規則から、書体を持つ規則を集める */
async function collectFontRules(files: string[], family: string): Promise<FontRules> {
  // ページに共通の style は、同じ文字列を 1 回だけ読む。
  const texts = new Set<string>();
  for (const f of files) {
    if (f.endsWith(".css")) texts.add(await readFile(f, "utf8"));
    if (f.endsWith(".html")) for (const t of styleTexts(await readFile(f, "utf8"))) texts.add(t);
  }
  return parseFontRules([...texts].join("\n"), family);
}

/** CSS から取り出した URL を、root の中のパスにする。外を指すときはビルドを止める */
export function inside(root: string, url: string): string {
  const path = resolve(root, `.${url}`);
  const rel = relative(root, path);
  if (
    !url.startsWith("/") ||
    url.startsWith("//") ||
    rel === "" ||
    rel === ".." ||
    rel.startsWith(`..${sep}`) ||
    isAbsolute(rel)
  )
    throw new Error(`${url}: 出力の外を指している`);
  return path;
}

async function collectFaces(css: string[], family: string): Promise<Face[]> {
  const seen = new Map<string, Face>();
  for (const f of css)
    for (const face of parseFaces(await readFile(f, "utf8"), family)) seen.set(face.url, face);
  return [...seen.values()];
}

/** CSS の url() の中で、URL 全体が一致する箇所を探す正規表現 */
const urlOf = (url: string): RegExp => new RegExp(`([("'])${escapeRegExp(url)}([)"'])`, "g");

/** 中身の SHA-256 の先頭 8 文字を base64url で返す */
export function contentHash(body: Uint8Array): string {
  return createHash("sha256").update(body).digest("base64url").slice(0, URL_HASH_LENGTH);
}

/** Vite の付けた hash を、作り直した中身の hash に差し替える */
export function hashedUrl(url: string, body: Uint8Array): string {
  return url.replace(HASHED, `.${contentHash(body)}.woff2`);
}

/** ディレクトリの下にある全てのファイルのパスを返す */
export async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries.filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
}

const kib = (n: number): string => (n / BYTES_PER_KIB).toFixed(0);
