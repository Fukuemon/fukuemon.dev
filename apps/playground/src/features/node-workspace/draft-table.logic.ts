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
export const pathsOverlap = (a: string, b: string): boolean =>
  a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);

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

const createsOrModifiesOverlap = (edit: DraftEdit, base: string): boolean => {
  switch (edit.kind) {
    case "write":
    case "create-directory":
      return pathsOverlap(edit.path, base);
    case "rename":
      return pathsOverlap(edit.to, base);
    case "remove":
      return false;
  }
};

const trackFinalPath = (
  initialPath: string,
  laterEdits: readonly RecordedDraftEdit[],
  { stopOnWrite }: { stopOnWrite: boolean },
): string | undefined => {
  let path = initialPath;
  for (const { edit } of laterEdits) {
    switch (edit.kind) {
      case "rename":
        path = remapPath(path, edit.from, edit.to);
        break;
      case "remove":
        if (isWithin(path, edit.path)) return undefined;
        break;
      case "write":
        if (stopOnWrite && edit.path === path) return undefined;
        break;
      case "create-directory":
        break;
    }
  }
  return path;
};

const resolveRemoveTarget = (
  table: DraftTable,
  initialPath: string,
  laterEdits: readonly RecordedDraftEdit[],
): string | undefined => {
  let target = initialPath;
  for (const next of laterEdits) {
    if (createsOrModifiesOverlap(next.edit, target)) return undefined;
    if (next.edit.kind === "rename" && isWithin(target, next.edit.from)) {
      const remapped = remapPath(target, next.edit.from, next.edit.to);
      if (
        next.timing === "before-read" ||
        (!existsAny(table, next.edit.from) &&
          !existsAny(table, target) &&
          existsAny(table, remapped))
      ) {
        target = remapped;
      }
    }
  }
  return target;
};

const isRenameAlreadyApplied = (
  table: DraftTable,
  from: string,
  originalTo: string,
  laterEdits: readonly RecordedDraftEdit[],
): boolean => {
  const touchingFrom = laterEdits.filter((next) => createsOrModifiesOverlap(next.edit, from));
  if (touchingFrom.length === 0) return false;
  if (touchingFrom.some((next) => next.timing === "before-read")) return true;
  if (
    touchingFrom.some((next) => {
      if (next.edit.kind !== "rename") return false;
      const expectedSource = isWithin(next.edit.from, originalTo)
        ? remapPath(next.edit.from, originalTo, from)
        : next.edit.from;
      return !existsAny(table, expectedSource);
    })
  ) {
    return true;
  }
  const finalTo = trackFinalPath(originalTo, laterEdits, { stopOnWrite: false });
  if (
    finalTo !== undefined &&
    !isWithin(finalTo, from) &&
    !isWithin(originalTo, finalTo) &&
    existsAny(table, finalTo)
  ) {
    return true;
  }
  return false;
};

const remapThroughApplied = (
  table: DraftTable,
  initialPath: string,
  laterEdits: readonly RecordedDraftEdit[],
  { allowDuringRead }: { allowDuringRead: boolean },
): string | undefined => {
  let path = initialPath;
  for (const next of laterEdits) {
    if (next.edit.kind === "rename" && isWithin(path, next.edit.from)) {
      const remapped = remapPath(path, next.edit.from, next.edit.to);
      const applied =
        next.timing === "before-read" ||
        (allowDuringRead &&
          !existsAny(table, next.edit.from) &&
          !existsAny(table, path) &&
          existsAny(table, remapped));
      if (applied) path = remapped;
    } else if (
      next.timing === "before-read" &&
      next.edit.kind === "remove" &&
      isWithin(path, next.edit.path)
    ) {
      return undefined;
    }
  }
  return path;
};

/**
 * 起動し直しの読み込み中に控えた操作を、読んだ表へ重ねる純粋な関数。
 * 不変条件 I1〜I5 を満たす。
 * - I1: 読み込みの開始前に完了した操作（before-read）は再実行しない。
 * - I2: 読み込み中に完了・未完了の write は、後続の失敗していない rename でパスを付け替え、remove や後続の同パス write で捨て、最新の中身だけを書く。
 * - I3: 読み込み中に完了・未完了の構造操作は、rename は from があり to が無いときだけ、remove は後続操作が配下に触れていないときだけ、create-directory は衝突しないときだけ適用する。
 * - I4: 例外を投げず、重ねられない操作（親がファイル、パスがディレクトリなど）は飛ばして既存のファイルやディレクトリを消さない。
 * - I5: 利用者が消すか移す操作をしていないファイルは表から消さない。
 */
export function replayDraftEdits(
  table: DraftTable,
  edits: readonly RecordedDraftEdit[],
): DraftTable {
  let current = table;

  for (let i = 0; i < edits.length; i++) {
    const entry = edits[i];
    if (!entry || entry.timing === "before-read") continue;
    const { edit } = entry;
    const later = edits.slice(i + 1);
    if (edit.kind === "rename") {
      const from = existsAny(current, edit.from)
        ? edit.from
        : remapThroughApplied(current, edit.from, later, { allowDuringRead: true });
      if (from === undefined) continue;
      const to = remapThroughApplied(current, edit.to, later, { allowDuringRead: false });
      if (to === undefined) {
        const removeFrom = resolveRemoveTarget(current, from, later);
        if (removeFrom !== undefined) current = removeDraftPath(current, removeFrom).table;
        continue;
      }
      if (!canRenamePath(current, from, to)) continue;
      if (isRenameAlreadyApplied(current, from, edit.to, later)) continue;
      current = renameDraftPath(current, from, to, { overwrite: false }).table;
    } else if (edit.kind === "remove") {
      const target = resolveRemoveTarget(current, edit.path, later);
      if (target === undefined) continue;
      current = removeDraftPath(current, target).table;
    }
  }

  for (let i = 0; i < edits.length; i++) {
    const entry = edits[i];
    if (!entry || entry.timing === "before-read" || entry.edit.kind !== "create-directory") {
      continue;
    }
    const targetPath = trackFinalPath(entry.edit.path, edits.slice(i + 1), { stopOnWrite: false });
    if (targetPath !== undefined && canCreateDirectory(current, targetPath)) {
      current = createDraftDirectory(current, targetPath).table;
    }
  }

  for (let i = 0; i < edits.length; i++) {
    const entry = edits[i];
    if (!entry || entry.timing === "before-read" || entry.edit.kind !== "write") continue;
    const targetPath = trackFinalPath(entry.edit.path, edits.slice(i + 1), { stopOnWrite: true });
    if (targetPath !== undefined && canWriteFile(current, targetPath)) {
      current = writeDraftFile(current, targetPath, entry.edit.contents).table;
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
