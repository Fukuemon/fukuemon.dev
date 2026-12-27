import type { FileEntry } from "@fukuemon/node-runtime";

/** 起動の前と途中で持つ、作業ディレクトリのファイルの表。空のディレクトリも directories に持つ。 */
export type DraftTable = {
  files: Readonly<Record<string, string>>;
  directories: ReadonlySet<string>;
};

/** 2 つのファイルの表の差。実行環境へは remove、directories、files の順に反映する。 */
export type DraftDiff = {
  remove: readonly string[];
  directories: readonly string[];
  files: readonly { path: string; contents: string }[];
};

/** 起動し直しの読み込み中に受け付けたファイル操作。読んだ作業ディレクトリへ後から重ねる。 */
export type DraftEdit =
  | { kind: "write"; path: string; contents: string }
  | { kind: "create-directory"; path: string }
  | { kind: "rename"; from: string; to: string }
  | { kind: "remove"; path: string };

/** 起動し直しの読み込みとの時間関係による操作の区分。 */
export type DraftEditTiming = "before-read" | "during-read" | "pending";

/** 起動し直しの読み込み中に控えた 1 件の操作と、読み込みとの時間関係。失敗した操作は含まない。 */
export type RecordedDraftEdit = {
  edit: DraftEdit;
  timing: DraftEditTiming;
};

/** 1 件の操作が直接対象とするパスの一覧を返す。 */
export const editPaths = (edit: DraftEdit): readonly string[] =>
  edit.kind === "rename" ? [edit.from, edit.to] : [edit.path];

/** 2 つのパスが同一か、一方が他方の配下にあるか。 */
const pathsOverlap = (a: string, b: string): boolean =>
  a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);

/** 2 つの操作の対象のパスに、同じものか、一方が他方の配下にあるものがあるか。 */
export const editsOverlap = (a: DraftEdit, b: DraftEdit): boolean =>
  editPaths(a).some((x) => editPaths(b).some((y) => pathsOverlap(x, y)));

const NODE_MODULES = "node_modules";

const parentOf = (path: string) => {
  const at = path.lastIndexOf("/");
  return at === -1 ? "" : path.slice(0, at);
};

const ancestorsOf = (path: string): string[] => {
  const parts = path.split("/");
  const result: string[] = [];
  for (let i = 1; i < parts.length; i++) result.push(parts.slice(0, i).join("/"));
  return result;
};

const isWithin = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

const hasOwnFile = (files: Readonly<Record<string, string>>, path: string) =>
  Object.hasOwn(files, path);

/** `node_modules` の下はパッケージのディレクトリまでをツリーに出す（packages/node-runtime/src/files.ts と同じ規則）。 */
function shouldDescend(path: string): boolean {
  const parts = path.split("/");
  const at = parts.lastIndexOf(NODE_MODULES);
  if (at === -1) return true;
  const rest = parts.slice(at + 1);
  if (rest.length === 0) return true;
  return rest.length === 1 && rest[0]?.startsWith("@") === true;
}

/** ファイルのマップと任意の追加ディレクトリから、ファイルの表を作る。ファイルの親ディレクトリも directories に含める。 */
export function createDraftTable(
  files: Readonly<Record<string, string>>,
  extraDirectories: Iterable<string> = [],
): DraftTable {
  const copied: Record<string, string> = {};
  const directories = new Set<string>();
  for (const [path, contents] of Object.entries(files)) {
    copied[path] = contents;
    for (const ancestor of ancestorsOf(path)) directories.add(ancestor);
  }
  for (const directory of extraDirectories) {
    if (directory === "") continue;
    for (const ancestor of ancestorsOf(directory)) directories.add(ancestor);
    directories.add(directory);
  }
  return { files: copied, directories };
}

/** パスが存在するか。親のディレクトリが無いときは失敗する。 */
export function existsInDraft(table: DraftTable, path: string): boolean {
  const parent = parentOf(path);
  if (parent !== "" && !table.directories.has(parent)) {
    throw new Error(`ENOENT: ${parent}`);
  }
  return hasOwnFile(table.files, path) || table.directories.has(path);
}

/** ファイルの中身を読む。無いときは失敗する。 */
export function readDraftFile(table: DraftTable, path: string): string {
  if (!hasOwnFile(table.files, path)) throw new Error(`ENOENT: ${path}`);
  return table.files[path] ?? "";
}

/** ファイルを書き、親のディレクトリを補う。同じパスのディレクトリか、祖先にファイルがあるときは失敗する。 */
export function writeDraftFile(
  table: DraftTable,
  path: string,
  contents: string,
): { table: DraftTable; changed: readonly string[] } {
  if (table.directories.has(path)) throw new Error(`EISDIR: ${path}`);
  for (const ancestor of ancestorsOf(path)) {
    if (hasOwnFile(table.files, ancestor)) throw new Error(`ENOTDIR: ${ancestor}`);
  }
  const files = { ...table.files, [path]: contents };
  const directories = new Set(table.directories);
  for (const ancestor of ancestorsOf(path)) directories.add(ancestor);
  return { table: { files, directories }, changed: [path] };
}

/** ディレクトリと親のディレクトリを作る。同じパスか祖先にファイルがあるときは失敗する。 */
export function createDraftDirectory(
  table: DraftTable,
  path: string,
): { table: DraftTable; changed: readonly string[] } {
  if (hasOwnFile(table.files, path)) throw new Error(`EEXIST: ${path}`);
  for (const ancestor of ancestorsOf(path)) {
    if (hasOwnFile(table.files, ancestor)) throw new Error(`ENOTDIR: ${ancestor}`);
  }
  if (table.directories.has(path)) return { table, changed: [] };
  const directories = new Set(table.directories);
  for (const ancestor of ancestorsOf(path)) directories.add(ancestor);
  directories.add(path);
  return { table: { files: table.files, directories }, changed: [path] };
}

const isDirectoryNonEmpty = (table: DraftTable, path: string) => {
  const prefix = `${path}/`;
  for (const file of Object.keys(table.files)) {
    if (file.startsWith(prefix)) return true;
  }
  for (const dir of table.directories) {
    if (dir.startsWith(prefix)) return true;
  }
  return false;
};

/** ファイルかディレクトリの名前を変える。overwrite が真のときは移動先を上書きする。 */
export function renameDraftPath(
  table: DraftTable,
  from: string,
  to: string,
  { overwrite = false }: { overwrite?: boolean } = {},
): { table: DraftTable; changed: readonly string[] } {
  const isFile = hasOwnFile(table.files, from);
  const isDirectory = table.directories.has(from);
  if (!isFile && !isDirectory) throw new Error(`ENOENT: ${from}`);
  if (from === to) return { table, changed: [] };
  if (isDirectory && isWithin(to, from)) throw new Error(`EINVAL: ${from} -> ${to}`);
  for (const ancestor of ancestorsOf(to)) {
    if (hasOwnFile(table.files, ancestor)) throw new Error(`ENOTDIR: ${ancestor}`);
  }
  if (!overwrite) {
    if (isFile && table.directories.has(to)) throw new Error(`EISDIR: ${to}`);
    if (isDirectory && hasOwnFile(table.files, to)) throw new Error(`ENOTDIR: ${to}`);
    if (isDirectory && table.directories.has(to) && isDirectoryNonEmpty(table, to)) {
      throw new Error(`ENOTEMPTY: ${to}`);
    }
  }

  const base = overwrite ? removeDraftPath(table, to).table : table;
  const files: Record<string, string> = {};
  const directories = new Set<string>();
  const changed = new Set<string>([from, to]);

  if (isFile) {
    for (const [path, contents] of Object.entries(base.files)) {
      if (path !== from) files[path] = contents;
    }
    files[to] = table.files[from] ?? "";
    for (const dir of base.directories) directories.add(dir);
    for (const ancestor of ancestorsOf(to)) directories.add(ancestor);
    return { table: { files, directories }, changed: [...changed] };
  }

  const suffix = (path: string) => (path === from ? to : `${to}${path.slice(from.length)}`);
  for (const [path, contents] of Object.entries(base.files)) {
    if (isWithin(path, from)) {
      const next = suffix(path);
      files[next] = contents;
      changed.add(path);
      changed.add(next);
    } else {
      files[path] = contents;
    }
  }
  for (const dir of base.directories) {
    directories.add(isWithin(dir, from) ? suffix(dir) : dir);
  }
  for (const ancestor of ancestorsOf(to)) directories.add(ancestor);
  return { table: { files, directories }, changed: [...changed] };
}

/** パスと、その配下のファイルとディレクトリをすべて消す。親のディレクトリは残す。 */
export function removeDraftPath(
  table: DraftTable,
  path: string,
): { table: DraftTable; changed: readonly string[] } {
  const files: Record<string, string> = {};
  const changed: string[] = [];
  let removed = false;
  for (const [filePath, contents] of Object.entries(table.files)) {
    if (isWithin(filePath, path)) {
      removed = true;
      changed.push(filePath);
    } else {
      files[filePath] = contents;
    }
  }
  const directories = new Set<string>();
  for (const dir of table.directories) {
    if (isWithin(dir, path)) {
      removed = true;
    } else {
      directories.add(dir);
    }
  }
  if (!removed) return { table, changed: [] };
  if (!changed.includes(path)) changed.unshift(path);
  return { table: { files, directories }, changed };
}

const remapPath = (path: string, from: string, to: string): string =>
  isWithin(path, from) ? (path === from ? to : `${to}${path.slice(from.length)}`) : path;

const existsAny = (table: DraftTable, path: string): boolean =>
  hasOwnFile(table.files, path) || table.directories.has(path);

const hasFileAncestor = (table: DraftTable, path: string): boolean =>
  ancestorsOf(path).some((ancestor) => hasOwnFile(table.files, ancestor));

const canWriteFile = (table: DraftTable, path: string): boolean =>
  !table.directories.has(path) && !hasFileAncestor(table, path);

const canCreateDirectory = (table: DraftTable, path: string): boolean =>
  !hasOwnFile(table.files, path) && !hasFileAncestor(table, path);

const canRenamePath = (table: DraftTable, from: string, to: string): boolean =>
  from !== to &&
  existsAny(table, from) &&
  !existsAny(table, to) &&
  !(table.directories.has(from) && isWithin(to, from)) &&
  !hasFileAncestor(table, to);

const isReflected = (
  table: DraftTable,
  edits: readonly RecordedDraftEdit[],
  index: number,
): boolean => {
  const entry = edits[index];
  if (!entry) return false;
  const { edit, timing } = entry;
  if (timing === "before-read") return true;
  switch (edit.kind) {
    case "write":
      return false;
    case "create-directory":
      return table.directories.has(edit.path);
    case "rename":
      if (!existsAny(table, edit.from)) return true;
      return (
        hasOwnFile(table.files, edit.from) &&
        table.directories.has(edit.to) &&
        edits
          .slice(index + 1)
          .some((next) => next.edit.kind === "write" && next.edit.path === edit.from)
      );
    case "remove":
      return !existsAny(table, edit.path);
  }
};

const placeWrite = (
  table: DraftTable,
  edits: readonly RecordedDraftEdit[],
  reflected: readonly boolean[],
  index: number,
): DraftTable => {
  const entry = edits[index];
  if (!entry || entry.edit.kind !== "write") return table;
  const originalPath = entry.edit.path;
  let targetPath = originalPath;
  for (let i = index + 1; i < edits.length; i++) {
    if (!reflected[i]) continue;
    const next = edits[i];
    if (!next) continue;
    switch (next.edit.kind) {
      case "rename":
        targetPath = remapPath(targetPath, next.edit.from, next.edit.to);
        break;
      case "remove":
        if (isWithin(targetPath, next.edit.path)) return table;
        break;
      case "write":
        if (next.timing === "before-read" && next.edit.path === targetPath) return table;
        break;
      case "create-directory":
        break;
    }
  }
  if (canWriteFile(table, targetPath)) {
    return writeDraftFile(table, targetPath, entry.edit.contents).table;
  }
  if (
    targetPath !== originalPath &&
    !existsAny(table, originalPath) &&
    canWriteFile(table, originalPath)
  ) {
    return writeDraftFile(table, originalPath, entry.edit.contents).table;
  }
  return table;
};

const hasLaterWriteWithin = (
  edits: readonly RecordedDraftEdit[],
  index: number,
  basePath: string,
): boolean => {
  for (let i = index + 1; i < edits.length; i++) {
    const next = edits[i];
    if (next?.edit.kind === "write" && isWithin(next.edit.path, basePath)) return true;
  }
  return false;
};

const applyStructural = (
  table: DraftTable,
  edits: readonly RecordedDraftEdit[],
  index: number,
): DraftTable => {
  const entry = edits[index];
  if (!entry) return table;
  const { edit } = entry;
  switch (edit.kind) {
    case "write":
      return table;
    case "create-directory":
      return canCreateDirectory(table, edit.path)
        ? createDraftDirectory(table, edit.path).table
        : table;
    case "rename":
      return canRenamePath(table, edit.from, edit.to)
        ? renameDraftPath(table, edit.from, edit.to, { overwrite: false }).table
        : table;
    case "remove":
      return hasLaterWriteWithin(edits, index, edit.path)
        ? table
        : removeDraftPath(table, edit.path).table;
  }
};

/**
 * 起動し直しの読み込み中に控えた操作を、読んだ表へ重ねる純粋な関数。
 * 前提 P1: during-read か pending の構造の操作より後に、パスの重なる構造の操作は無い（workspace-files.adapter が断る）。
 * 1. 元の表で反映済みかを判定する。rename は移動元が無いとき、または移動元がファイル・移動先がディレクトリで表に存在し後の操作に移動元への書き込みがあるとき（移動後に空いたパスへ同名ファイルを作り直した場合）に反映済みとみなし、それ以外で移動元と移動先の両方があるときは未反映として元の名前に入力を残す。
 * 2. 呼んだ順に、before-read でない書き込みと未反映の during-read 構造操作を適用する。書き込みは後の反映済み操作で付け替え・破棄し、付け替えた先に書けず元のパスが空なら元のパスに書く。
 * 3. 呼んだ順に、未反映の pending 構造操作を適用する。
 * 構造操作の条件と理由:
 * - rename: canRenamePath が真のときだけ適用し、移動先の別のファイルの上書きを防ぐ。
 * - remove: 対象そのものか配下への後の書き込み（before-read を含む）が無いときだけ適用し、削除を頼んだ後の入力と rm の後に作り直したファイルの消失を防ぐ。
 * - create-directory: canCreateDirectory が真のときだけ適用し、例外と既存のファイルの消失を防ぐ。
 */
export function replayDraftEdits(
  table: DraftTable,
  edits: readonly RecordedDraftEdit[],
): DraftTable {
  const reflected = edits.map((_, index) => isReflected(table, edits, index));
  let current = table;
  for (let index = 0; index < edits.length; index++) {
    const entry = edits[index];
    if (!entry) continue;
    if (entry.edit.kind === "write") {
      if (entry.timing !== "before-read") current = placeWrite(current, edits, reflected, index);
    } else if (entry.timing === "during-read" && !reflected[index]) {
      current = applyStructural(current, edits, index);
    }
  }
  for (let index = 0; index < edits.length; index++) {
    const entry = edits[index];
    if (entry && entry.edit.kind !== "write" && entry.timing === "pending" && !reflected[index]) {
      current = applyStructural(current, edits, index);
    }
  }
  return current;
}

/** ディレクトリを先に、それぞれを名前の順に並べた、作業ディレクトリのツリーの一覧。 */
export function toDraftEntries(table: DraftTable): FileEntry[] {
  const childrenByParent = new Map<
    string,
    { name: string; path: string; kind: FileEntry["kind"] }[]
  >();
  const addChild = (path: string, kind: FileEntry["kind"]) => {
    const parent = parentOf(path);
    const name = parent === "" ? path : path.slice(parent.length + 1);
    const list = childrenByParent.get(parent) ?? [];
    list.push({ name, path, kind });
    childrenByParent.set(parent, list);
  };
  for (const dir of table.directories) addChild(dir, "directory");
  for (const file of Object.keys(table.files)) addChild(file, "file");

  const entries: FileEntry[] = [];
  const visit = (directory: string) => {
    const items = [...(childrenByParent.get(directory) ?? [])].sort(
      (a, b) =>
        Number(b.kind === "directory") - Number(a.kind === "directory") ||
        a.name.localeCompare(b.name),
    );
    for (const item of items) {
      entries.push({ path: item.path, kind: item.kind });
      if (item.kind === "directory" && shouldDescend(item.path)) {
        visit(item.path);
      }
    }
  };
  visit("");
  return entries;
}

const depthOf = (path: string) => path.split("/").length;

/** 2 つの表の差（消すパス、作るディレクトリ、書くファイル）を求める。 */
export function diffDraftTables(from: DraftTable, to: DraftTable): DraftDiff {
  const removedDirectories: string[] = [];
  const candidateDirs = [...from.directories]
    .filter((dir) => !to.directories.has(dir))
    .sort((a, b) => depthOf(a) - depthOf(b) || a.localeCompare(b));
  for (const dir of candidateDirs) {
    if (!removedDirectories.some((removed) => isWithin(dir, removed))) {
      removedDirectories.push(dir);
    }
  }

  const removedFiles = Object.keys(from.files)
    .filter(
      (path) =>
        !hasOwnFile(to.files, path) &&
        !removedDirectories.some((removed) => isWithin(path, removed)),
    )
    .sort((a, b) => a.localeCompare(b));

  const remove = [...removedDirectories, ...removedFiles].sort((a, b) => a.localeCompare(b));

  const directories = [...to.directories]
    .filter((dir) => !from.directories.has(dir))
    .sort((a, b) => depthOf(a) - depthOf(b) || a.localeCompare(b));

  const files = Object.entries(to.files)
    .filter(([path, contents]) => !hasOwnFile(from.files, path) || from.files[path] !== contents)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, contents]) => ({ path, contents }));

  return { remove, directories, files };
}

/** 2 つの表に差が無いか。 */
export const isDraftDiffEmpty = (diff: DraftDiff): boolean =>
  diff.remove.length === 0 && diff.directories.length === 0 && diff.files.length === 0;

/** 2 つのファイルツリーの一覧が同じ内容か。 */
export const sameFileTree = (a: readonly FileEntry[], b: readonly FileEntry[]): boolean =>
  a.length === b.length &&
  a.every((entry, i) => entry.path === b[i]?.path && entry.kind === b[i]?.kind);
