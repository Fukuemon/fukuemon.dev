import type { FileEntry } from "@fukuemon/node-runtime";
import type { FileTreeState } from "@fukuemon/ui";
import { isSafeFilePath } from "@fukuemon/playground-project";

import {
  isExcludedFromSave,
  isInExcludedDirectory,
} from "../../../domain/project/save-rules.logic";
import { sameLines } from "../../../shared/lib/line-diff.logic";
import { isWithin, nameOf } from "./tree.logic";

/** 依存を入れ直すと中身が変わるファイル。訪問者が書き換えても印を出さない。 */
const UNMARKED_NAMES = new Set(["package-lock.json"]);

const isUnmarked = (path: string) =>
  isInExcludedDirectory(path) || UNMARKED_NAMES.has(nameOf(path));

/** 印を付けるために中身を読むファイルのパス。元のコードにあり、一覧にも残るファイルだけである。 */
export function pathsToRead(
  base: Readonly<Record<string, string>>,
  entries: readonly FileEntry[],
): string[] {
  return entries
    .filter((entry) => entry.kind === "file" && Object.hasOwn(base, entry.path))
    .map((entry) => entry.path)
    .filter((path) => !isUnmarked(path));
}

/**
 * 一覧の項目ごとの印を決める。印の無い項目は入れない。閉じたディレクトリの印は子孫の印をまとめたもので、開いている間に隠すのは一覧の側である。
 *
 * @param base - 元のコード
 * @param entries - 今の一覧
 * @param contents - 元のコードにあるファイルの今の中身。読めていないファイルは入れない
 * @param unsaved - 保存が通っていないパス。ディレクトリのパスは、その下の全てのファイルに当たる
 * @param unsavable - 中身が保存されないファイルのパス。パスの規則に合わないファイルと同じく、未保存を付けない
 */
export function fileStates(
  base: Readonly<Record<string, string>>,
  entries: readonly FileEntry[],
  contents: ReadonlyMap<string, string>,
  unsaved: ReadonlySet<string>,
  unsavable: ReadonlySet<string> = new Set(),
): ReadonlyMap<string, FileTreeState> {
  const states = new Map<string, FileTreeState>();
  const unsavedPaths = [...unsaved];
  for (const { path, kind } of entries) {
    if (kind === "directory" || isUnmarked(path)) continue;
    const original = Object.hasOwn(base, path) ? base[path] : undefined;
    const current = contents.get(path);
    let change: FileTreeState["change"];
    if (original === undefined) change = "add";
    else if (current !== undefined && !sameLines(original, current)) change = "change";
    const isSaved = !isExcludedFromSave(path) && isSafeFilePath(path) && !unsavable.has(path);
    const isUnsaved = isSaved && unsavedPaths.some((target) => isWithin(path, target));
    if (change === undefined && !isUnsaved) continue;
    states.set(path, { unsaved: isUnsaved, change });
    for (let at = path.lastIndexOf("/"); at > 0; at = path.lastIndexOf("/", at - 1)) {
      const directory = path.slice(0, at);
      const inner = states.get(directory);
      states.set(directory, {
        unsaved: isUnsaved || inner?.unsaved === true,
        change: change !== undefined ? "inner" : inner?.change,
      });
    }
  }
  return states;
}
