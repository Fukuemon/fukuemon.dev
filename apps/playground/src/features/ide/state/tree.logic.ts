import type { FileEntry } from "@fukuemon/node-runtime";
import type { TreeNode } from "@fukuemon/ui";

import { isSafeFilePath } from "@fukuemon/playground-project";

type MutableNode = { id: string; label: string; children?: MutableNode[] };

const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
/** パスの最後の名前。 */
export const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** 実行環境のファイルの一覧を、FileTree の木にする。項目の id は、作業ディレクトリからのパスである。一覧の順を保つ。 */
export function toTreeNodes(entries: readonly FileEntry[]): TreeNode[] {
  const roots: MutableNode[] = [];
  const directories = new Map<string, MutableNode>();
  for (const entry of entries) {
    const node: MutableNode = { id: entry.path, label: nameOf(entry.path) };
    if (entry.kind === "directory") {
      node.children = [];
      directories.set(entry.path, node);
    }
    const parent = directories.get(parentOf(entry.path));
    (parent?.children ?? roots).push(node);
  }
  return roots;
}

/**
 * 一覧の末尾に薄い文字で置く項目の id。教材のファイルを先に見せるためである。
 * 一番上の階層の名前だけで決め、項目の種類と作った人は見ない。
 */
export const TRAILING_IDS: readonly string[] = ["node_modules", "package-lock.json"];

const isTrailing = (path: string) => TRAILING_IDS.includes(path.split("/", 1)[0] ?? "");

/** 一番上の階層の TRAILING_IDS の項目を、その下の項目と一緒に末尾へ移す。ほかの順は保つ。 */
export const trailingLast = (entries: readonly FileEntry[]): FileEntry[] => [
  ...entries.filter((entry) => !isTrailing(entry.path)),
  ...entries.filter((entry) => isTrailing(entry.path)),
];

/** 始めに開くディレクトリ。path のファイルまでの、全ての祖先である。 */
export const ancestorDirectories = (path: string): string[] =>
  path
    .split("/")
    .slice(0, -1)
    .map((_, index, parts) => parts.slice(0, index + 1).join("/"));

/** 親のディレクトリのパスと名前から、新しい項目のパスを作る。 */
export const childPath = (parentId: string | undefined, name: string) =>
  parentId === undefined ? name : `${parentId}/${name}`;

/** 項目の名前を変えたときの、新しいパス。ディレクトリは変えない。 */
export const renamedPath = (path: string, name: string) =>
  childPath(parentOf(path) || undefined, name);

/** path が base そのものか、base のディレクトリの下にあるか。 */
export const isWithin = (path: string, base: string) =>
  path === base || path.startsWith(`${base}/`);

/** 初期ファイルの一覧。実行環境を起動できなかったときに、読み取り専用のツリーに使う。 */
export function projectEntries(files: Readonly<Record<string, string>>): FileEntry[] {
  const directories = new Set<string>();
  for (const path of Object.keys(files)) {
    const parts = path.split("/");
    for (let i = 1; i < parts.length; i++) directories.add(parts.slice(0, i).join("/"));
  }
  return [
    ...[...directories].sort().map((path): FileEntry => ({ path, kind: "directory" })),
    ...Object.keys(files)
      .sort()
      .map((path): FileEntry => ({ path, kind: "file" })),
  ];
}

const existsMessage = (path: string) => `${path} は既にあります。別の名前にしてください。`;

/**
 * 新しい項目と、名前を変えた項目の名前を確かめ、使えないときは理由の文を返す。
 * 同じパスの項目があるときは、上書きしない。`/` を含む名前と、`.` と `..` は、ほかのディレクトリを指すので断る。`\\` か NUL を含むパスと、`__proto__` の区切りを持つパスは、起動し直しと保存でファイルが消えるので断る。
 * FileTree の欄も同じ名前を断るが、FileTree を通らない呼び出しでもツリーの一覧にある項目を上書きしないよう、実行の前に確認する。中身を読まないディレクトリ（node_modules の下）の項目は見ない。
 */
export function nameError(
  name: string,
  path: string,
  existing: { has: (path: string) => boolean },
): string | undefined {
  if (name.trim() === "") return "名前を入れてください。";
  if (name.includes("/") || name === "." || name === "..") {
    return "名前に / を含めることと、. と .. だけの名前にすることはできません。";
  }
  if (!isSafeFilePath(path)) {
    return "名前に \\ を含めることと、__proto__ という名前にすることはできません。別の名前にしてください。";
  }
  if (existing.has(path)) return existsMessage(path);
  return undefined;
}

/**
 * nameError で断らない名前を、実行環境のファイルシステムでも確かめ、同じパスがあるときは理由の文を返す。
 * ツリーに出さない node_modules のパッケージの中身は、ツリーの一覧では見えないので、ここで確かめる。確かめられないときは、確定せずに理由を返す。
 */
export async function nameErrorInRuntime(
  name: string,
  path: string,
  existing: { has: (path: string) => boolean },
  exists: (path: string) => Promise<boolean>,
): Promise<string | undefined> {
  const invalid = nameError(name, path, existing);
  if (invalid !== undefined) return invalid;
  try {
    if (await exists(path)) return existsMessage(path);
  } catch {
    return `${path} が既にあるかを確認できませんでした。もう一度試してください。`;
  }
  return undefined;
}

/** node_modules とその下は、パッケージのディレクトリまでしか一覧に出さず、保存もしないので、移す先にしない。 */
export const canMoveInto = (directory: string) => !directory.split("/").includes("node_modules");
