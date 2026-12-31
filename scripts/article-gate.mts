/**
 * `main` と `develop` への pull request で、記事の確認に使う関数の集まり。
 *
 * 引数の `root` は、pull request の中身を取り出したリポジトリである。ファイルはデータとして読み、実行しない。
 */

import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import {
  listCodeBlocks,
  listEmbedNames,
  listHtmlNodes,
  listImageUrls,
  parseArticleMarkdown,
  PLAYGROUND_LANG,
} from "../apps/web/src/features/playground-catalog/embeds.logic.ts";
import { isEmbedName } from "../packages/playground-project/src/index.ts";
import { manifestProblem } from "./unkernel-manifest.mts";
import { listUnkernelMaterials, selectServedMaterials } from "./unkernel-materials.mts";

const ARTICLES_DIR = "apps/web/src/content/articles";
const MATERIALS_DIR = "materials/articles";
const RUNTIME_IMAGES_ORIGIN = "https://runtime-images.fukuemon.dev";
const PUBLIC_STATUSES: readonly unknown[] = ["published", "archived"];
const IMAGE_FILE = /\.(png|jpe?g|webp|avif|gif)$/;
const PLAYGROUND_PATH = /(^|\/)playground\//;
const TEACHING_FILE = new RegExp(`^${ARTICLES_DIR}/(?:[^/]+/)?playground/([^/]+)/`);
const URL_WITH_SCHEME_OR_ROOT = /^([a-z][a-z0-9+.-]*:|\/)/i;
const SVG_DATA_URL = /^data:image\/svg/i;
/** ブラウザがコメントとして読む範囲。`<!-->` と `--!>` もコメントを閉じる */
const HTML_COMMENT = /<!--(?:-?>|[\s\S]*?--!?>)/g;
/** コードの meta の 1 項目。Expressive Code と同じく、引用符や `/` や `{}` で囲んだ値は 1 つにまとめて読む */
const META_OPTION =
  /(?:^|\s)(?:([^\s="'/{]+)\s*=\s*)?(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|\/(?:[^\\/]|\\.)*\/|\{[^}]*\}|(\S+))/g;
const FENCE_LANGS = new Set(
  "ts tsx js jsx json sh bash sql go html css yaml toml md diff text mermaid playground".split(" "),
);

/** pull request の種類。`main` 向けは、出す元のブランチで分ける。 */
type PullRequestKind = "release" | "article" | "unsupported" | "develop-target" | "other";

/** `sameRepository` が false の `develop` と `article/` は、fork のブランチなので受け付けない。 */
function classifyPullRequest(
  baseRef: string,
  headRef: string,
  sameRepository: boolean,
): PullRequestKind {
  if (baseRef === "develop") return "develop-target";
  if (baseRef !== "main") return "other";
  if (!sameRepository) return "unsupported";
  if (headRef === "develop") return "release";
  return headRef.startsWith("article/") ? "article" : "unsupported";
}

const git = (root: string, args: readonly string[]): string =>
  execFileSync("git", [...args], { cwd: root, encoding: "utf8" });

const nullSeparated = (output: string): string[] => output.split("\0").filter(Boolean);

/** `main` が分岐の後に変え、`head` が取り込んでいないファイル。マージのコミットだけの差は含めない。 */
function missingMainChanges(root: string, main: string, head: string): string[] {
  const base = git(root, ["merge-base", main, head]).trim();
  return nullSeparated(git(root, ["diff", "--name-only", "--no-renames", "-z", base, main]));
}

/** `HEAD` が、`head` を第 2 の親にするマージのコミットか */
function isMergeOf(root: string, head: string): boolean {
  const [, , second, ...rest] = git(root, ["rev-list", "--parents", "-n", "1", "HEAD"])
    .trim()
    .split(" ");
  return rest.length === 0 && second === git(root, ["rev-parse", `${head}^{commit}`]).trim();
}

/** pull request のマージで向き先に入る変更のファイル。削除と、名前を変える前のパスも含む。 */
function mergedFiles(root: string): string[] {
  return nullSeparated(git(root, ["diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD"]));
}

/** 記事の原稿か。シリーズの index と、`playground/` の下は記事にしない。 */
function isArticlePath(path: string): boolean {
  if (!path.startsWith(`${ARTICLES_DIR}/`) || !path.endsWith(".md")) return false;
  const inner = path.slice(ARTICLES_DIR.length + 1);
  return !/^[^/]+\/index\.md$/.test(inner) && !PLAYGROUND_PATH.test(inner);
}

/** 記事かシリーズの本文か。`playground/` の下は本文にしない。 */
const isBodyPath = (path: string): boolean =>
  path.startsWith(`${ARTICLES_DIR}/`) && path.endsWith(".md") && !PLAYGROUND_PATH.test(path);

/** 記事のディレクトリの通常のファイルの、`root` からのパス。 */
function listArticleDirFiles(root: string): string[] {
  return readdirSync(join(root, ARTICLES_DIR), { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join("/"))
    .sort();
}

const isArticleContent = (path: string): boolean =>
  path.startsWith(`${ARTICLES_DIR}/`) || path.startsWith(`${MATERIALS_DIR}/`);

/** `materials/articles/` か、記事のルートの直下かシリーズの下の `playground/<名前>/` の教材か */
function isTeachingFile(path: string): boolean {
  if (path.startsWith(`${MATERIALS_DIR}/`)) return true;
  const name = TEACHING_FILE.exec(path)?.[1];
  return name !== undefined && isEmbedName(name);
}

/**
 * `article/` の pull request で変えてよい場所か。原稿は `.md` だけで、svg の画像は許さない。
 * `playground/` の下は、教材の置き場の条件に合うものだけを許す。
 */
function isAllowedPath(path: string): boolean {
  if (isTeachingFile(path)) return true;
  if (!path.startsWith(`${ARTICLES_DIR}/`) || PLAYGROUND_PATH.test(path)) return false;
  return path.endsWith(".md") || IMAGE_FILE.test(path);
}

/** 変えてはいけないファイル。シンボリックリンクは、許した場所の外を指せるので受け付けない。 */
export function fileProblems(root: string, changed: readonly string[]): string[] {
  return changed.flatMap((path) => {
    if (!isAllowedPath(path)) return [`${path}: 記事の pull request では変えられないファイル`];
    const stat = lstatSync(join(root, path), { throwIfNoEntry: false });
    return stat === undefined || stat.isFile() ? [] : [`${path}: 通常のファイルでない`];
  });
}

/** フェンスが指定する言語。`diff` は、meta の `lang` の言語で色を付ける。 */
function fenceLangs({ lang, meta }: Readonly<{ lang: string | null; meta: string | null }>) {
  if (lang === null) return [];
  if (lang !== "diff") return [lang];
  const inner = [...(meta ?? "").matchAll(META_OPTION)]
    .filter(([, key]) => key?.toLowerCase() === "lang")
    .map(([, , double, single, bare]) => double ?? single ?? bare ?? "")
    .filter(Boolean);
  return [lang, ...inner];
}

/** 変えた記事のコードのフェンスのうち、言語が一覧に無いもの。言語の無いフェンスは通す。 */
function fenceProblems(root: string, changed: readonly string[]): string[] {
  return changed
    .filter((path) => isArticleContent(path) && path.endsWith(".md"))
    .filter((path) => !PLAYGROUND_PATH.test(path) && existsSync(join(root, path)))
    .flatMap((path) =>
      listCodeBlocks(readFileSync(join(root, path), "utf8")).flatMap((block) =>
        fenceLangs(block)
          .filter((lang) => !FENCE_LANGS.has(lang))
          .map((lang) => `${path}:${block.line}: フェンスの言語 ${lang} は使えない`),
      ),
    );
}

/**
 * 変えた記事の `playground` のフェンスのうち、サイトが埋め込みの名前として読まないもの。
 * サイトは、脚注の中の埋め込みのページを作らない。
 */
function embedProblems(root: string, changed: readonly string[]): string[] {
  return changed
    .filter((path) => isArticlePath(path) && existsSync(join(root, path)))
    .flatMap((path) => {
      const source = readFileSync(join(root, path), "utf8");
      const unmatched = listEmbedNames(parseArticleMarkdown(source).content);
      return listCodeBlocks(source)
        .filter(({ lang }) => lang === PLAYGROUND_LANG)
        .flatMap(({ value, line }) => {
          const name = value.trim();
          const index = unmatched.indexOf(name);
          if (index === -1) {
            return [`${path}:${line}: サイトが表示できない場所にある埋め込み: ${name}`];
          }
          unmatched.splice(index, 1);
          return [];
        });
    });
}

/** 変えた記事とシリーズの本文の HTML。コメントだけのものは除く。 */
function htmlProblems(root: string, changed: readonly string[]): string[] {
  const problems = changed
    .filter((path) => isBodyPath(path) && existsSync(join(root, path)))
    .flatMap((path) =>
      listHtmlNodes(readFileSync(join(root, path), "utf8"))
        .filter(({ value }) => value.replace(HTML_COMMENT, "").trim() !== "")
        .map(({ line }) => `${path}:${line}: HTML は書けない（コメントだけは書ける）`),
    );
  // constraint: 開きタグと閉じタグは別の節になるので、同じ行の文は 1 つにする
  return [...new Set(problems)];
}

/** ファイルの先頭のバイトを latin1 の文字列にしたときの、拡張子ごとの形 */
const IMAGE_SIGNATURES: Readonly<Record<string, RegExp>> = {
  png: /^\x89PNG\r\n\x1a\n/,
  jpg: /^\xff\xd8\xff/,
  jpeg: /^\xff\xd8\xff/,
  gif: /^GIF8[79]a/,
  webp: /^RIFF[^]{4}WEBP/,
  // constraint: ftyp の box は、大きさ、"ftyp"、major brand、版、compatible brand の順に 4 バイトずつ並ぶ
  avif: /^[^]{4}ftyp(?:[^]{8}(?:[^]{4})*?)?avi[fs]/,
};

/** ファイルの先頭のバイトが示す画像の形式が、拡張子の形式と同じか */
function hasImageSignature(file: string): boolean {
  const extension = IMAGE_FILE.exec(file)?.[1];
  if (extension === undefined) return false;
  const bytes = readFileSync(file);
  // constraint: avif の brand は先頭の box の中だけを見る。box の大きさは先頭の 4 バイトにある
  const header = extension === "avif" ? bytes.subarray(0, boxSize(bytes)) : bytes;
  return IMAGE_SIGNATURES[extension]?.test(header.toString("latin1")) === true;
}

const boxSize = (bytes: Buffer): number =>
  bytes.length < Uint32Array.BYTES_PER_ELEMENT ? 0 : bytes.readUInt32BE(0);

/** 変えた画像のうち、中身が拡張子の形式でないもの。教材の置き場は、拡張子も中身も限らない。 */
function imageFileProblems(root: string, changed: readonly string[]): string[] {
  return changed
    .filter((path) => IMAGE_FILE.test(path) && !isTeachingFile(path))
    .filter((path) => existsSync(join(root, path)) && !hasImageSignature(join(root, path)))
    .map((path) => `${path}: 中身が拡張子の画像の形式でない`);
}

/** `article` の相対の参照先の、`root` からのパス。相対の参照でないか、読めなければ `undefined`。 */
function referencedFile(article: string, url: string): string | undefined {
  if (URL_WITH_SCHEME_OR_ROOT.test(url)) return undefined;
  try {
    return join(dirname(article), decodeURIComponent(url.replace(/[?#].*$/, "")));
  } catch {
    return undefined;
  }
}

/** 記事が相対パスで参照する画像の、使えない理由。使えれば `undefined` を返す。 */
function referencedImageProblem(root: string, article: string, url: string): string | undefined {
  if (SVG_DATA_URL.test(url)) return "svg の画像は使えない";
  if (URL_WITH_SCHEME_OR_ROOT.test(url)) return undefined;
  const file = referencedFile(article, url);
  if (file === undefined) return `画像の参照先を読めない: ${url}`;
  const target = join(root, file);
  const outside = relative(root, target).startsWith("..");
  if (outside || !statSync(target, { throwIfNoEntry: false })?.isFile()) {
    return `画像の参照先が無い: ${url}`;
  }
  return hasImageSignature(target)
    ? undefined
    : `png、jpeg、webp、avif、gif でない画像は使えない: ${url}`;
}

/**
 * 記事とシリーズの本文の画像のうち、使えないもの。
 * 変えていない本文は、この pull request が変えたか消したファイルの参照だけを確かめる。
 */
function imageReferenceProblems(root: string, changed: readonly string[]): string[] {
  const touched = new Set(changed);
  return listArticleDirFiles(root)
    .filter(isBodyPath)
    .flatMap((path) =>
      listImageUrls(readFileSync(join(root, path), "utf8")).flatMap(({ url, line }) => {
        if (!touched.has(path) && !touched.has(referencedFile(path, url) ?? "")) return [];
        const problem = referencedImageProblem(root, path, url);
        return problem === undefined ? [] : [`${path}:${line}: ${problem}`];
      }),
    );
}

/** 変えた記事のうち、`status` が `published` でも `archived` でもないもの。 */
export function statusProblems(root: string, changed: readonly string[]): string[] {
  return changed
    .filter((path) => isArticlePath(path) && existsSync(join(root, path)))
    .filter((path) => {
      const { frontmatter } = parseArticleMarkdown(readFileSync(join(root, path), "utf8"));
      return !PUBLIC_STATUSES.includes(frontmatter["status"]);
    })
    .map((path) => `${path}: status が published か archived でない`);
}

/** 全ての記事の埋め込みのうち、教材の `playground.json` が無いもの。教材を消した pull request も止める。 */
export function materialProblems(root: string): string[] {
  return listArticleDirFiles(root)
    .filter(isArticlePath)
    .flatMap((path) =>
      listEmbedNames(parseArticleMarkdown(readFileSync(join(root, path), "utf8")).content)
        .filter(
          (name) => !existsSync(join(root, dirname(path), "playground", name, "playground.json")),
        )
        .map((name) => `${path}: 埋め込む教材が無い: ${name}`),
    );
}

/**
 * 変えた記事と教材が関わる、公開する Node の教材のうち、配信元にイメージが無いか、
 * イメージが教材の package-lock.json から作ったものでないもの。
 */
async function imageProblems(
  root: string,
  changed: readonly string[],
  origin: string,
  request: typeof fetch = fetch,
): Promise<string[]> {
  const touched = selectServedMaterials(
    listUnkernelMaterials({ root, sampleIds: [] }),
    false,
  ).filter(({ embed }) =>
    changed.some((path) => path === embed?.articlePath || path.startsWith(`${embed?.dir}/`)),
  );
  const results = await Promise.all(
    touched.map(async ({ materialId, lockPath, embed }) => {
      const lock = join(root, lockPath);
      if (!existsSync(lock)) return [`${materialId}: ${lockPath} が無い`];
      const problem = await manifestProblem(origin, materialId, request, readFileSync(lock));
      return problem === undefined
        ? []
        : [
            `${materialId}: ${origin} のイメージを使えない: ${problem}。先に教材 ${embed?.name} のイメージを配置する`,
          ];
    }),
  );
  return results.flat();
}

/** 確認する pull request。`head` と `main` は、`root` で解決できるコミットである。 */
type PullRequest = Readonly<{
  root: string;
  baseRef: string;
  headRef: string;
  sameRepository: boolean;
  head: string;
  main: string;
}>;

async function articleBranchProblems(root: string, request: typeof fetch): Promise<string[]> {
  const changed = mergedFiles(root);
  // constraint: 許していないファイルがある間は中身を読まない。リンクは、pull request の外のファイルを指せる
  const forbidden = fileProblems(root, changed);
  if (forbidden.length > 0) return forbidden;
  const missing = materialProblems(root);
  return [
    ...fenceProblems(root, changed),
    ...htmlProblems(root, changed),
    ...embedProblems(root, changed),
    ...imageFileProblems(root, changed),
    ...imageReferenceProblems(root, changed),
    ...statusProblems(root, changed),
    ...missing,
    ...(missing.length > 0
      ? []
      : await imageProblems(root, changed, RUNTIME_IMAGES_ORIGIN, request)),
  ];
}

/**
 * pull request の種類に応じた確認の、失敗の理由を返す。通れば空になる。
 * `develop` 向けと `article/` では、`root` の `HEAD` を、pull request をマージしたコミットにする。
 */
export async function pullRequestProblems(
  pullRequest: PullRequest,
  request: typeof fetch = fetch,
): Promise<string[]> {
  const { root, baseRef, headRef, sameRepository, head, main } = pullRequest;
  const kind = classifyPullRequest(baseRef, headRef, sameRepository);
  if ((kind === "article" || kind === "develop-target") && !isMergeOf(root, head)) {
    return ["確認するコミットが、pull request のマージのコミットでない"];
  }
  switch (kind) {
    case "article":
      return articleBranchProblems(root, request);
    case "release": {
      const missing = missingMainChanges(root, main, head);
      if (missing.length === 0) return [];
      return [
        `main の変更が develop に無い。先に main を sync/ のブランチから develop へ取り込む: ${missing.join(", ")}`,
      ];
    }
    case "develop-target": {
      const missing = new Set(missingMainChanges(root, main, "HEAD"));
      return mergedFiles(root)
        .filter((path) => isArticleContent(path) && missing.has(path))
        .map((path) => `${path}: main の変更を取り込んでいない。先に main を取り込む`);
    }
    case "unsupported":
      return ["main への pull request は、このリポジトリの develop か article/ のブランチから出す"];
    case "other":
      return [];
  }
}
