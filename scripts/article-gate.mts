/**
 * `main` と `develop` への pull request で、記事の確認に使う関数の集まり。
 *
 * 引数の `root` は、pull request の中身を取り出したリポジトリである。ファイルはデータとして読み、実行しない。
 */

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import {
  listEmbedNames,
  parseArticleMarkdown,
} from "../apps/web/src/features/playground-catalog/embeds.logic.ts";
import { manifestProblem } from "./unkernel-manifest.mts";
import { listUnkernelMaterials, selectServedMaterials } from "./unkernel-materials.mts";

const ARTICLES_DIR = "apps/web/src/content/articles";
const PUBLIC_STATUSES: readonly unknown[] = ["published", "archived"];

/** pull request の種類。`main` 向けは、出す元のブランチで分ける。 */
export type PullRequestKind = "release" | "article" | "unsupported" | "develop-target" | "other";

/** `sameRepository` が false の `develop` と `article/` は、fork のブランチなので受け付けない。 */
export function classifyPullRequest(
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
export function missingMainChanges(root: string, main: string, head: string): string[] {
  const base = git(root, ["merge-base", main, head]).trim();
  return nullSeparated(git(root, ["diff", "--name-only", "--no-renames", "-z", base, main]));
}

/** pull request が分岐の後に変えたファイル。削除と、名前を変える前のパスも含む。 */
export function changedFiles(root: string, base: string, head: string): string[] {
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
export async function imageProblems(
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
