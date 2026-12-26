import { describe, expect, it } from "vitest";

import {
  createDraftDirectory,
  createDraftTable,
  diffDraftTables,
  existsInDraft,
  isDraftDiffEmpty,
  readDraftFile,
  removeDraftPath,
  renameDraftPath,
  replayDraftEdits,
  sameFileTree,
  toDraftEntries,
  writeDraftFile,
} from "./draft-table.logic";

describe("draft-table.logic", () => {
  it("初期ファイルと追加ディレクトリから表を作り、親ディレクトリを補う", () => {
    const table = createDraftTable({ "src/index.js": "a" }, ["empty/nested", ""]);
    expect(table.files).toStrictEqual({ "src/index.js": "a" });
    expect([...table.directories].sort()).toStrictEqual(["empty", "empty/nested", "src"]);
  });

  it("exists と read でファイルとディレクトリを調べ、親や対象が無いときは失敗する", () => {
    const table = createDraftTable({ "src/a.js": "hello" }, ["empty"]);
    expect(existsInDraft(table, "src/a.js")).toBe(true);
    expect(existsInDraft(table, "empty")).toBe(true);
    expect(existsInDraft(table, "src/b.js")).toBe(false);
    expect(readDraftFile(table, "src/a.js")).toBe("hello");
    expect(() => existsInDraft(table, "missing/a.js")).toThrow("ENOENT");
    expect(() => readDraftFile(table, "missing.js")).toThrow("ENOENT");
  });

  it("ファイルとディレクトリの作成で、種別が衝突するときは失敗する", () => {
    const table = createDraftTable({ "src/a.js": "1" });
    expect(() => writeDraftFile(table, "src", "x")).toThrow("EISDIR");
    expect(() => writeDraftFile(table, "src/a.js/child.js", "x")).toThrow("ENOTDIR");
    expect(() => createDraftDirectory(table, "src/a.js")).toThrow("EEXIST");
    expect(() => createDraftDirectory(table, "src/a.js/sub")).toThrow("ENOTDIR");
    expect(createDraftDirectory(table, "src").changed).toStrictEqual([]);
  });

  it("ファイルとディレクトリの名前を変え、不正な移動は失敗する", () => {
    const initial = createDraftTable({ "src/a.js": "1", "src/sub/b.js": "2" }, ["empty"]);
    const movedFile = renameDraftPath(initial, "src/a.js", "lib/a.js");
    expect(movedFile.table.files).toStrictEqual({ "lib/a.js": "1", "src/sub/b.js": "2" });
    expect(movedFile.changed).toStrictEqual(["src/a.js", "lib/a.js"]);

    const movedDir = renameDraftPath(initial, "src", "app");
    expect(movedDir.table.files).toStrictEqual({ "app/a.js": "1", "app/sub/b.js": "2" });
    expect(movedDir.table.directories.has("app/sub")).toBe(true);
    expect(movedDir.table.directories.has("src")).toBe(false);

    expect(renameDraftPath(initial, "src/a.js", "src/a.js").changed).toStrictEqual([]);
    expect(() => renameDraftPath(initial, "none.js", "x.js")).toThrow("ENOENT");
    expect(() => renameDraftPath(initial, "src", "src/nested")).toThrow("EINVAL");
    expect(() => renameDraftPath(initial, "empty", "src/a.js/x")).toThrow("ENOTDIR");
    expect(() => renameDraftPath(initial, "src/a.js", "empty")).toThrow("EISDIR");
    expect(() => renameDraftPath(initial, "empty", "src/a.js")).toThrow("ENOTDIR");
    expect(() => renameDraftPath(initial, "empty", "src")).toThrow("ENOTEMPTY");
  });

  it("ファイルを消しても親のディレクトリは残り、ディレクトリを消すと配下も消える", () => {
    const initial = createDraftTable({ "src/a.js": "1", "src/sub/b.js": "2" });
    const removedFile = removeDraftPath(initial, "src/sub/b.js");
    expect(removedFile.table.files).toStrictEqual({ "src/a.js": "1" });
    expect(removedFile.table.directories.has("src/sub")).toBe(true);

    const removedDir = removeDraftPath(initial, "src");
    expect(removedDir.table.files).toStrictEqual({});
    expect([...removedDir.table.directories]).toStrictEqual([]);

    expect(removeDraftPath(initial, "missing").changed).toStrictEqual([]);
  });

  it("ツリーの一覧はディレクトリを先に名前順で並べ、node_modules はパッケージのディレクトリまでにする", () => {
    const table = createDraftTable({
      "index.js": "a",
      "src/b.js": "b",
      "src/a.js": "a",
      "node_modules/pkg/index.js": "x",
      "node_modules/@scope/lib/index.js": "y",
    });
    const entries = toDraftEntries(table);
    expect(entries).toStrictEqual([
      { path: "node_modules", kind: "directory" },
      { path: "node_modules/@scope", kind: "directory" },
      { path: "node_modules/@scope/lib", kind: "directory" },
      { path: "node_modules/pkg", kind: "directory" },
      { path: "src", kind: "directory" },
      { path: "src/a.js", kind: "file" },
      { path: "src/b.js", kind: "file" },
      { path: "index.js", kind: "file" },
    ]);
    expect(sameFileTree(entries, [...entries])).toBe(true);
    expect(sameFileTree(entries, entries.slice(1))).toBe(false);
  });

  describe("diffDraftTables", () => {
    it("差が無いときは空を返す", () => {
      const a = createDraftTable({ "index.js": "a" }, ["empty"]);
      const diff = diffDraftTables(a, createDraftTable({ "index.js": "a" }, ["empty"]));
      expect(isDraftDiffEmpty(diff)).toBe(true);
      expect(diff).toStrictEqual({ remove: [], directories: [], files: [] });
    });

    it("追加、変更、削除の差を求める", () => {
      const from = createDraftTable({ "a.js": "1", "b.js": "2", "c.js": "3" });
      const to = createDraftTable({ "a.js": "1", "b.js": "updated", "d/e.js": "4" });
      expect(diffDraftTables(from, to)).toStrictEqual({
        remove: ["c.js"],
        directories: ["d"],
        files: [
          { path: "b.js", contents: "updated" },
          { path: "d/e.js", contents: "4" },
        ],
      });
    });

    it("名前の変更は旧パスの削除と新パスの作成になる", () => {
      const from = createDraftTable({ "src/old.js": "v" });
      const to = renameDraftPath(from, "src/old.js", "src/new.js").table;
      expect(diffDraftTables(from, to)).toStrictEqual({
        remove: ["src/old.js"],
        directories: [],
        files: [{ path: "src/new.js", contents: "v" }],
      });
    });

    it("空のディレクトリの追加、名前の変更、削除を差に含める", () => {
      const from = createDraftTable({ "index.js": "1" }, ["old-empty"]);
      const withNew = createDraftDirectory(from, "a/b").table;
      const renamed = renameDraftPath(withNew, "old-empty", "new-empty").table;
      expect(diffDraftTables(from, renamed)).toStrictEqual({
        remove: ["old-empty"],
        directories: ["a", "new-empty", "a/b"],
        files: [],
      });
    });

    it("ディレクトリごと消したときは最も浅い親だけを remove に入れる", () => {
      const from = createDraftTable({ "src/nested/a.js": "1", "src/b.js": "2" });
      const to = removeDraftPath(from, "src").table;
      expect(diffDraftTables(from, to)).toStrictEqual({
        remove: ["src"],
        directories: [],
        files: [],
      });
    });

    it("ファイルとディレクトリの種別が変わったときは remove と追加の両方に入れる", () => {
      const from = createDraftTable({ item: "file", "dir/a.js": "1" });
      const to = createDraftTable({ "item/child.js": "2", dir: "now-file" });
      expect(diffDraftTables(from, to)).toStrictEqual({
        remove: ["dir", "item"],
        directories: ["item"],
        files: [
          { path: "dir", contents: "now-file" },
          { path: "item/child.js", contents: "2" },
        ],
      });
    });
  });

  describe("replayDraftEdits", () => {
    it("読み込み中に控えた操作を順に重ね、既に反映済みの名前変更でも失敗しない", () => {
      const readBeforeRename = createDraftTable({ "a.js": "0" });
      const readAfterRename = createDraftTable({ "b.js": "1" });
      const edits = [
        { kind: "write", path: "a.js", contents: "1" },
        { kind: "rename", from: "a.js", to: "b.js" },
        { kind: "write", path: "b.js", contents: "2" },
        { kind: "create-directory", path: "empty" },
        { kind: "remove", path: "none.js" },
      ] as const;

      expect(replayDraftEdits(readBeforeRename, edits).files).toStrictEqual({ "b.js": "2" });
      expect(replayDraftEdits(readAfterRename, edits).files).toStrictEqual({ "b.js": "2" });
      expect(replayDraftEdits(readAfterRename, edits).directories.has("empty")).toBe(true);
    });

    it("すでに移動済みの rename だけのときは何もしない", () => {
      const alreadyMoved = createDraftTable({ "b.js": "1" });
      const result = replayDraftEdits(alreadyMoved, [{ kind: "rename", from: "a.js", to: "b.js" }]);
      expect(result.files).toStrictEqual({ "b.js": "1" });
    });

    it("ディレクトリと同じパスへ write されたときは置き換える", () => {
      const table = createDraftTable({ "x/a.js": "1" });
      const result = replayDraftEdits(table, [{ kind: "write", path: "x", contents: "file" }]);
      expect(result.files).toStrictEqual({ x: "file" });
      expect(result.directories.has("x")).toBe(false);
    });
  });
});
