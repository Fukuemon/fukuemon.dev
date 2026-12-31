/**
 * unkernel のイメージを引く教材の一覧を、サンプルの ID と記事の原稿から計算する。教材の ID と package-lock.json の場所の正本である。
 *
 * build-unkernel-images.mts、check-unkernel-materials.mts、check-unkernel-manifests.mts、画面仕様の撮影が共有する。
 * 一覧のファイルは持たない。教材の ID は materialIdOf、埋め込みの名前の抽出は apps/web のビルドと同じ関数を使う。
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { NODE_SAMPLE_IDS } from "../apps/playground/src/domain/samples/sample-ids.ts";
import { materialIdOf } from "../apps/playground/src/domain/project/material-id.ts";
import { isMaterialId } from "../apps/playground/src/features/licenses/manifest.logic.ts";
import {
  listEmbedNames,
  parseArticleMarkdown,
} from "../apps/web/src/features/playground-catalog/embeds.logic.ts";
import { SAMPLE_CONTENT_DIRS } from "../apps/web/src/shared/sample-content.ts";
import { resolveImagePaths } from "./unkernel-images.mts";

const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));
const ARTICLES_DIR = "apps/web/src/content/articles";
const LOCKS_DIR = "apps/playground/src/domain/locks";
/** 本物のファイルで持つサンプルの置き場。ここに無いサンプルの lock は LOCKS_DIR にある。 */
const SAMPLES_DIR = "materials/samples";
const LOCK_FILE = "package-lock.json";
const STATUSES = ["draft", "published", "archived"] as const;

type ArticleStatus = (typeof STATUSES)[number];

/** 記事に埋め込む教材の、埋め込みの ID と置き場。パスはリポジトリのルートからの相対パス。 */
type ArticleEmbed = Readonly<{
  embedId: string;
  name: string;
  articlePath: string;
  dir: string;
}>;

/** unkernel のイメージを作る教材の 1 件。サンプルは `embed` を持たない。 */
export type UnkernelMaterial = Readonly<{
  materialId: string;
  /** リポジトリのルートからの相対パス。 */
  lockPath: string;
  /** サンプルは常に `published` にする。 */
  status: ArticleStatus;
  embed?: ArticleEmbed;
}>;

/** 一覧を計算する入力。テストがリポジトリの代わりのディレクトリと ID を渡す。 */
type Source = Readonly<{ root?: string; sampleIds?: readonly string[] }>;

const toPosix = (path: string): string => path.split(sep).join("/");

/** 記事の Markdown を並べる。apps/web の articlesLoader と同じく、シリーズの index と `playground/` の下は記事にしない。 */
function articlePaths(root: string): string[] {
  const base = join(root, ARTICLES_DIR);
  if (!existsSync(base)) throw new Error(`記事のディレクトリが無い: ${base}`);
  return readdirSync(base, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && /\.mdx?$/.test(entry.name))
    .map((entry) => toPosix(relative(base, join(entry.parentPath, entry.name))))
    .filter((path) => !/^[^/]+\/index\.mdx?$/.test(path) && !/(^|\/)playground\//.test(path))
    .sort()
    .map((path) => `${ARTICLES_DIR}/${path}`);
}

/** 記事の状態。省いた記事は、content-model の schema の既定と同じ `draft` にする。 */
function statusOf(frontmatter: Record<string, unknown>, path: string): ArticleStatus {
  if (!Object.hasOwn(frontmatter, "status") || frontmatter["status"] === undefined) return "draft";
  const value = frontmatter["status"];
  const status = STATUSES.find((candidate) => candidate === value);
  if (status === undefined) throw new Error(`${path}: status を読めない`);
  return status;
}

/** 埋め込みのディレクトリの playground.json が、Node の実行環境か。 */
function isNodeProject(root: string, dir: string): boolean {
  const config = join(root, dir, "playground.json");
  if (!existsSync(config)) throw new Error(`${dir}/playground.json が無い`);
  const parsed: unknown = JSON.parse(readFileSync(config, "utf8"));
  return (
    typeof parsed === "object" && parsed !== null && "tool" in parsed && parsed.tool === "node"
  );
}

/** 1 本の記事が埋め込む Node の教材。 */
function articleMaterials(root: string, articlePath: string): UnkernelMaterial[] {
  const source = readFileSync(join(root, articlePath), "utf8");
  const { frontmatter, content } = parseArticleMarkdown(source);
  const names = listEmbedNames(content);
  if (names.length === 0) return [];
  const rawContentId = frontmatter["contentId"];
  const contentId = typeof rawContentId === "string" ? rawContentId.trim() : "";
  if (!contentId) throw new Error(`${articlePath}: contentId が無い`);
  const status = statusOf(frontmatter, articlePath);
  return names.flatMap((name) => {
    const dir = `${toPosix(dirname(articlePath))}/playground/${name}`;
    if (!isNodeProject(root, dir)) return [];
    const embedId = `${contentId}/${name}`;
    return [
      {
        materialId: materialIdOf(embedId),
        lockPath: `${dir}/${LOCK_FILE}`,
        status,
        embed: { embedId, name, articlePath, dir },
      },
    ];
  });
}

/** `archived` を含む全ての教材。整合の確認だけが使う。 */
function allMaterials({
  root = REPO_ROOT,
  sampleIds = NODE_SAMPLE_IDS,
}: Source): UnkernelMaterial[] {
  const samples = sampleIds.map(
    (id): UnkernelMaterial => ({
      materialId: materialIdOf(id),
      lockPath: `${existsSync(join(root, SAMPLES_DIR, id)) ? SAMPLES_DIR : LOCKS_DIR}/${id}/${LOCK_FILE}`,
      status: "published",
    }),
  );
  return [...samples, ...articlePaths(root).flatMap((path) => articleMaterials(root, path))];
}

/**
 * イメージを作る教材の一覧。サンプルと、`published` と `draft` の記事の Node の埋め込みである。
 * `astro build` は `archived` の記事を書き出さないので、`archived` は含めない。
 */
export function listUnkernelMaterials(source: Source = {}): UnkernelMaterial[] {
  return allMaterials(source).filter((material) => material.status !== "archived");
}

/** サンプル記事が埋め込む教材か。本番のサイトはサンプル記事を書き出さない。 */
function isSampleArticleMaterial({ embed }: UnkernelMaterial): boolean {
  return SAMPLE_CONTENT_DIRS.some((dir) =>
    embed?.articlePath.startsWith(`${ARTICLES_DIR}/${dir}/`),
  );
}

/**
 * 配信元で確認する教材を選ぶ。`includeDrafts` が無ければ、本番に出る教材だけにする。
 * 本番に出るのは、サンプルと、サンプル記事でない `published` の記事の教材である。
 */
export function selectServedMaterials(
  materials: readonly UnkernelMaterial[],
  includeDrafts: boolean,
): UnkernelMaterial[] {
  return materials.filter((material) =>
    includeDrafts
      ? material.status === "published" || material.status === "draft"
      : material.status === "published" && !isSampleArticleMaterial(material),
  );
}

/** 一覧に無い教材の ID なら例外を投げる。 */
export function assertListedMaterial(
  materials: readonly UnkernelMaterial[],
  materialId: string,
): void {
  if (materials.some((material) => material.materialId === materialId)) return;
  const known = materials.map((material) => material.materialId).join("、");
  throw new Error(`教材の一覧に無い --material-id: ${materialId}（一覧: ${known}）`);
}

/** 記事の `playground/<名前>/` にある Node のプロジェクトのディレクトリ。 */
function nodeProjectDirs(root: string): string[] {
  const base = join(root, ARTICLES_DIR);
  return readdirSync(base, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name === "playground.json")
    .map((entry) => toPosix(relative(root, entry.parentPath)))
    .filter((dir) => /\/playground\/[^/]+$/.test(dir) && isNodeProject(root, dir));
}

/** ID の形、配信のパス、lock の有無の誤り。 */
function materialProblems(root: string, material: UnkernelMaterial): string[] {
  const { materialId, lockPath } = material;
  const paths = resolveImagePaths({ materialId, osId: "os", nmId: "nm", unkernelVersion: "v" });
  return [
    ...(isMaterialId(materialId) && paths.ok ? [] : [`教材の ID の形が違う: ${materialId}`]),
    ...(existsSync(join(root, lockPath)) ? [] : [`${materialId} の lock が無い: ${lockPath}`]),
  ];
}

/**
 * 教材の一覧と、リポジトリの中のファイルの食い違いを文にして返す。食い違いが無ければ空になる。
 * ID の重なりと形、lock の欠落、一覧に無い locks のディレクトリ、どの記事も埋め込まない Node のプロジェクトを見る。
 */
export function findMaterialProblems(source: Source = {}): string[] {
  const { root = REPO_ROOT, sampleIds = NODE_SAMPLE_IDS } = source;
  const all = allMaterials({ root, sampleIds });
  const active = all.filter((material) => material.status !== "archived");
  const ids = active.map((material) => material.materialId);
  const duplicates = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
  const locksDir = join(root, LOCKS_DIR);
  const lockDirs = existsSync(locksDir)
    ? readdirSync(locksDir, { withFileTypes: true }).filter((entry) => entry.isDirectory())
    : [];
  const embedded = new Set(all.map((material) => material.embed?.dir));
  return [
    ...duplicates.map((id) => `教材の ID が重なっている: ${id}`),
    ...active.flatMap((material) => materialProblems(root, material)),
    ...lockDirs
      .filter((entry) => !sampleIds.includes(entry.name))
      .map((entry) => `一覧に無い locks のディレクトリ: ${LOCKS_DIR}/${entry.name}`),
    ...nodeProjectDirs(root)
      .filter((dir) => !embedded.has(dir))
      .map((dir) => `どの記事も埋め込まない Node のプロジェクト: ${dir}`),
  ];
}
