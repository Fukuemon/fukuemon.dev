import { readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import { escapeRegExp } from "./font-rules";
import { contentHash, listFiles } from "./subset-fonts";

/** Vite の付けた hash を含む CSS の名前の末尾 */
const HASHED_CSS = /\.[\w-]{8}\.css$/;

/** HTML の href 属性で、URL 全体が一致する箇所を探す正規表現 */
const hrefOf = (url: string): RegExp =>
  new RegExp(
    `(href\\s*=\\s*)(["'])${escapeRegExp(url)}\\2|(href\\s*=\\s*)${escapeRegExp(url)}(?=[\\s>])`,
    "gi",
  );

type CssRename = {
  oldPath: string;
  oldUrl: string;
  newPath: string;
  newUrl: string;
  body: Buffer;
};

/** Vite の付けた hash を、書き換えた CSS の中身の hash に差し替える */
export function hashedCssUrl(url: string, body: Uint8Array): string {
  return url.replace(HASHED_CSS, `.${contentHash(body)}.css`);
}

/**
 * ビルドの後に書き換えた CSS のファイル名を、書き換えた後の中身の hash で付け直し、
 * HTML の `<link>` などの参照を新しい名前に差し替える。
 * HTML の参照を差し替えた後に、出力された JS やほかの CSS に古い CSS の URL が残っていればビルドを止める。
 * 全ての書体の書き換えが終わった後に 1 回だけ実行する
 */
export function rehashCss(targets: ReadonlySet<string>): AstroIntegration {
  return {
    name: "rehash-css",
    hooks: {
      "astro:build:done": async ({ dir, logger }) => {
        if (targets.size === 0) return;
        const root = resolve(fileURLToPath(dir));
        const renames: CssRename[] = [];
        // 書き換えと削除の前に、対象の検証と参照の検査を全て終える。途中で止まると、出力が書き換えの途中のまま残る。
        for (const target of targets) {
          const oldPath = resolve(target);
          const oldUrl = toOutputUrl(root, oldPath);
          if (!HASHED_CSS.test(oldUrl))
            throw new Error(`${oldUrl}: 名前の hash を差し替えられない`);
          if (!(await stat(oldPath).catch(() => undefined))?.isFile())
            throw new Error(`${oldUrl}: 名前を付け直す CSS が出力に無い`);
          const body = await readFile(oldPath);
          const newUrl = hashedCssUrl(oldUrl, body);
          if (newUrl === oldUrl) continue;
          renames.push({
            oldPath,
            oldUrl,
            newPath: join(root, ...newUrl.slice(1).split("/")),
            newUrl,
            body,
          });
        }
        if (renames.length === 0) return;

        const files = await listFiles(root);
        const renamedOldPaths = new Set(renames.map((r) => r.oldPath));
        const htmlWrites: [string, string][] = [];
        for (const file of files) {
          if (file.endsWith(".html")) {
            const current = await readFile(file, "utf8");
            const next = replaceCssHref(current, renames);
            assertNoLingeringRefs(root, file, next, renames);
            if (next !== current) htmlWrites.push([file, next]);
          } else if (file.endsWith(".js") || file.endsWith(".mjs") || file.endsWith(".css")) {
            if (renamedOldPaths.has(resolve(file))) continue;
            const body = await readFile(file, "utf8");
            assertNoLingeringRefs(root, file, body, renames);
          }
        }
        for (const rename of renames) {
          assertNoLingeringRefs(root, rename.newPath, rename.body.toString("utf8"), renames);
        }

        const newPaths = new Set(renames.map((r) => r.newPath));
        for (const { newPath, body } of renames) await writeFile(newPath, body);
        for (const [file, next] of htmlWrites) await writeFile(file, next);
        for (const { oldPath } of renames) {
          if (!newPaths.has(oldPath)) await rm(oldPath);
        }
        logger.info(`rehash-css: ${renames.length} files renamed`);
      },
    },
  };
}

/** 出力先のディレクトリの中のパスを、`/` 始まりの URL にする。外を指すときはビルドを止める */
function toOutputUrl(root: string, filePath: string): string {
  const rel = relative(root, filePath);
  if (rel === "" || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel))
    throw new Error(`${filePath}: 出力の外を指している`);
  return `/${rel.split(sep).join("/")}`;
}

/** HTML 内の `href` にある旧 CSS の URL を、新しい URL に差し替える */
function replaceCssHref(html: string, renames: readonly CssRename[]): string {
  let next = html;
  for (const { oldUrl, newUrl } of renames) {
    next = next.replace(
      hrefOf(oldUrl),
      (
        _,
        quotedPrefix: string | undefined,
        quote: string | undefined,
        unquotedPrefix: string | undefined,
      ) =>
        quotedPrefix !== undefined && quote !== undefined
          ? `${quotedPrefix}${quote}${newUrl}${quote}`
          : `${unquotedPrefix ?? ""}${newUrl}`,
    );
  }
  return next;
}

/** 出力ファイルの中で、旧 CSS の URL 全体（または同じディレクトリからの相対パス）が残っているかを調べる正規表現 */
function lingeringUrlPattern(oldUrl: string, sameDir: boolean): RegExp {
  const withoutSlash = escapeRegExp(oldUrl.slice(1));
  const pattern = sameDir
    ? `(?:/?${withoutSlash}|\\./${escapeRegExp(basename(oldUrl))})`
    : `/?${withoutSlash}`;
  return new RegExp(`(?:^|[("'\`\\s=])${pattern}(?=$|[)"'\`\\s;?#])`);
}

/** 出力ファイルに古い CSS の URL が残っていればビルドを止める */
function assertNoLingeringRefs(
  root: string,
  file: string,
  content: string,
  renames: readonly CssRename[],
): void {
  const fileDir = dirname(resolve(file));
  for (const { oldPath, oldUrl } of renames) {
    const sameDir = fileDir === dirname(oldPath);
    if (lingeringUrlPattern(oldUrl, sameDir).test(content)) {
      const rel = relative(root, resolve(file)).split(sep).join("/");
      throw new Error(`${rel}: 古い CSS の URL（${oldUrl}）が残っている`);
    }
  }
}
