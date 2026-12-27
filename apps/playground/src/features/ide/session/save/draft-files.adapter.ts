import {
  type FileContents,
  type FileEntry,
  type NodeRuntime,
  type ReadAllOptions,
  ReadLimitError,
  isExcludedPath,
} from "@fukuemon/node-runtime";

import { createStore } from "../../../../shared/store/store";
import {
  type DraftTable,
  createDraftDirectory,
  createDraftTable,
  existsInDraft,
  readDraftFile,
  removeDraftPath,
  renameDraftPath,
  sameFileTree,
  toDraftEntries,
  writeDraftFile,
} from "./draft-table.logic";

/** 起動の前と途中で使う、ファイルの表の読み書きの口。書くたびに表を更新し、tree と changes で知らせる。 */
export type DraftFiles = {
  files: NodeRuntime["files"];
  /** 今のファイルの表を写したスナップショットを返す。 */
  snapshot: () => DraftTable;
  /** 表の中身を丸ごと差し替える。初期の状態に戻すときと、起動し直しの読み込み後に使う。 */
  replace: (next: Readonly<Record<string, string>> | DraftTable) => void;
};

const encoder = new TextEncoder();

const isDraftTable = (value: Readonly<Record<string, string>> | DraftTable): value is DraftTable =>
  "directories" in value && value.directories instanceof Set && "files" in value;

/** 文字列のバイト数を UTF-8 で数え、maxBytes を超えるか NUL を含むものは text を null にする。 */
function readAllFromTable(
  table: DraftTable,
  { exclude, maxBytes, limit }: ReadAllOptions,
): FileContents[] {
  const entries: FileContents[] = [];
  let fileCount = 0;
  let totalBytes = 0;
  const paths = Object.keys(table.files)
    .filter((path) => !isExcludedPath(path, exclude))
    .sort((a, b) => a.localeCompare(b));

  for (const path of paths) {
    const contents = table.files[path] ?? "";
    const size = encoder.encode(contents).byteLength;
    fileCount += 1;
    totalBytes += size;
    if (limit && (fileCount > limit.files || totalBytes > limit.bytes)) {
      throw new ReadLimitError();
    }
    entries.push({
      path,
      kind: "file",
      size,
      text: size > maxBytes || contents.includes("\0") ? null : contents,
    });
  }
  return entries;
}

/**
 * ファイルの表を、NodeRuntime["files"] と同じ形で読み書きできるようにする。
 * 書くたびに onFilesChange を呼び、state.bootFiles を最新に保つ。
 */
export function createDraftFiles(
  initial: Readonly<Record<string, string>>,
  onFilesChange?: (files: Readonly<Record<string, string>>) => void,
): DraftFiles {
  let table = createDraftTable(initial);
  const tree = createStore<readonly FileEntry[]>(toDraftEntries(table));
  const listeners = new Set<(paths: readonly string[]) => void>();

  const notify = (paths: readonly string[]) => {
    if (paths.length === 0) return;
    for (const listener of listeners) listener(paths);
  };

  const commit = (next: DraftTable, changed: readonly string[]) => {
    table = next;
    onFilesChange?.(table.files);
    const nextTree = toDraftEntries(table);
    if (!sameFileTree(nextTree, tree.getSnapshot())) tree.set(nextTree);
    notify(changed);
  };

  const files: NodeRuntime["files"] = {
    tree,
    changes: {
      subscribe: (onChange) => {
        listeners.add(onChange);
        return () => listeners.delete(onChange);
      },
    },
    exists: async (path) => existsInDraft(table, path),
    read: async (path) => readDraftFile(table, path),
    readAll: async (options) => readAllFromTable(table, options),
    write: async (path, contents) => {
      const result = writeDraftFile(table, path, contents);
      commit(result.table, result.changed);
    },
    createDirectory: async (path) => {
      const result = createDraftDirectory(table, path);
      commit(result.table, result.changed);
    },
    rename: async (from, to) => {
      const result = renameDraftPath(table, from, to);
      commit(result.table, result.changed);
    },
    remove: async (path) => {
      const result = removeDraftPath(table, path);
      commit(result.table, result.changed);
    },
  };

  return {
    files,
    snapshot: () => table,
    replace: (next) => {
      const nextTable = isDraftTable(next) ? next : createDraftTable(next);
      const changed = new Set<string>([
        ...Object.keys(table.files),
        ...Object.keys(nextTable.files),
      ]);
      commit(nextTable, [...changed]);
    },
  };
}
