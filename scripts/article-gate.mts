/**
 * `main` と `develop` への pull request で、記事の確認に使う関数の集まり。
 *
 * 引数の `root` は、pull request の中身を取り出したリポジトリである。ファイルはデータとして読み、実行しない。
 */

import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import {
  listCodeBlocks,
  listEmbedNames,
  parseArticleMarkdown,
} from "../apps/web/src/features/playground-catalog/embeds.logic.ts";
import { manifestProblem } from "./unkernel-manifest.mts";
import { listUnkernelMaterials, selectServedMaterials } from "./unkernel-materials.mts";

const ARTICLES_DIR = "apps/web/src/content/articles";
const MATERIALS_DIR = "materials/articles";
const SHELL_ORIGIN = "https://shell.fukuemon.dev";
const PUBLIC_STATUSES: readonly unknown[] = ["published", "archived"];
const IMAGE_FILE = /\.(png|jpe?g|webp|avif|gif)$/;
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

/** pull request が分岐の後に変えたファイル。削除と、名前を変える前のパスも含む。 */
function changedFiles(root: string, base: string, head: string): string[] {
  return nullSeparated(
    git(root, ["diff", "--name-only", "--no-renames", "-z", `${base}...${head}`]),
  );
}

/** 記事の原稿か。シリーズの index と、`playground/` の下は記事にしない。 */
function isArticlePath(path: string): boolean {
  if (!path.startsWith(`${ARTICLES_DIR}/`) || !path.endsWith(".md")) return false;
  const inner = path.slice(ARTICLES_DIR.length + 1);
  return !/^[^/]+\/index\.md$/.test(inner) && !/(^|\/)playground\//.test(inner);
}

const isArticleContent = (path: string): boolean =>
  path.startsWith(`${ARTICLES_DIR}/`) || path.startsWith(`${MATERIALS_DIR}/`);

/** `article/` の pull request で変えてよい場所か。原稿は `.md` だけで、svg の画像は許さない。 */
function isAllowedPath(path: string): boolean {
  if (path.startsWith(`${MATERIALS_DIR}/`)) return true;
  if (!path.startsWith(`${ARTICLES_DIR}/`)) return false;
  return /(^|\/)playground\/[^/]+\//.test(path) || path.endsWith(".md") || IMAGE_FILE.test(path);
}

/** 変えてはいけないファイル。シンボリックリンクは、許した場所の外を指せるので受け付けない。 */
export function fileProblems(root: string, changed: readonly string[]): string[] {
  return changed.flatMap((path) => {
    if (!isAllowedPath(path)) return [`${path}: 記事の pull request では変えられないファイル`];
    const stat = lstatSync(join(root, path), { throwIfNoEntry: false });
    return stat === undefined || stat.isFile() ? [] : [`${path}: 通常のファイルでない`];
  });
}

/** 変えた記事のコードのフェンスのうち、言語が一覧に無いもの。言語の無いフェンスは通す。 */
export function fenceProblems(root: string, changed: readonly string[]): string[] {
  return changed
    .filter((path) => isArticleContent(path) && path.endsWith(".md"))
    .filter((path) => !/(^|\/)playground\//.test(path) && existsSync(join(root, path)))
    .flatMap((path) =>
      listCodeBlocks(readFileSync(join(root, path), "utf8"))
        .filter(({ lang }) => lang !== null && !FENCE_LANGS.has(lang))
        .map(({ lang, line }) => `${path}:${line}: フェンスの言語 ${lang} は使えない`),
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
  const articles = join(root, ARTICLES_DIR);
  return readdirSync(articles, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join("/"))
    .filter(isArticlePath)
    .sort()
    .flatMap((path) =>
      listEmbedNames(parseArticleMarkdown(readFileSync(join(root, path), "utf8")).content)
        .filter(
          (name) => !existsSync(join(root, dirname(path), "playground", name, "playground.json")),
        )
        .map((name) => `${path}: 埋め込む教材が無い: ${name}`),
    );
}

/** 変えた記事と教材が関わる、公開する Node の教材のうち、配信元にイメージが無いもの。 */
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
    touched.map(async ({ materialId }) => {
      const problem = await manifestProblem(origin, materialId, request);
      return problem === undefined
        ? []
        : [`${materialId}: ${origin} に教材のイメージが無い: ${problem}`];
    }),
  );
  return results.flat();
}

/** 確認する pull request。`base` と `head` は、`root` で解決できるコミットである。 */
type PullRequest = Readonly<{
  root: string;
  baseRef: string;
  headRef: string;
  sameRepository: boolean;
  base: string;
  head: string;
  main: string;
}>;

async function articleBranchProblems(
  { root, base, head }: PullRequest,
  request: typeof fetch,
): Promise<string[]> {
  const changed = changedFiles(root, base, head);
  // constraint: 許していないファイルがある間は中身を読まない。リンクは、pull request の外のファイルを指せる
  const forbidden = fileProblems(root, changed);
  if (forbidden.length > 0) return forbidden;
  const missing = materialProblems(root);
  return [
    ...fenceProblems(root, changed),
    ...statusProblems(root, changed),
    ...missing,
    ...(missing.length > 0 ? [] : await imageProblems(root, changed, SHELL_ORIGIN, request)),
  ];
}

/**
 * pull request の種類に応じた確認の、失敗の理由を返す。通れば空になる。
 * `root` の作業ツリーは、`develop` 向けと `article/` では、pull request をマージした結果にする。
 */
export async function pullRequestProblems(
  pullRequest: PullRequest,
  request: typeof fetch = fetch,
): Promise<string[]> {
  const { root, baseRef, headRef, sameRepository, base, head, main } = pullRequest;
  switch (classifyPullRequest(baseRef, headRef, sameRepository)) {
    case "article":
      return articleBranchProblems(pullRequest, request);
    case "release": {
      const missing = missingMainChanges(root, main, head);
      if (missing.length === 0) return [];
      return [
        `main の変更が develop に無い。先に main を sync/ のブランチから develop へ取り込む: ${missing.join(", ")}`,
      ];
    }
    case "develop-target": {
      const missing = new Set(missingMainChanges(root, main, "HEAD"));
      return changedFiles(root, base, head)
        .filter((path) => isArticleContent(path) && missing.has(path))
        .map((path) => `${path}: main の変更を取り込んでいない。先に main を取り込む`);
    }
    case "unsupported":
      return ["main への pull request は、このリポジトリの develop か article/ のブランチから出す"];
    case "other":
      return [];
  }
}
