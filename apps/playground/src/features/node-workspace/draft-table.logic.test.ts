import { describe, expect, it } from "vitest";

import {
  type DraftEdit,
  type DraftEditTiming,
  type DraftTable,
  type RecordedDraftEdit,
  createDraftDirectory,
  createDraftTable,
  diffDraftTables,
  editPaths,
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
    const asTiming = (
      edits: readonly DraftEdit[],
      timing: DraftEditTiming = "during-read",
    ): RecordedDraftEdit[] => edits.map((edit) => ({ edit, timing }));

    it("読み込み中に控えた操作を順に重ね、既に反映済みの名前変更でも失敗しない", () => {
      const readBeforeRename = createDraftTable({ "a.js": "0" });
      const readAfterRename = createDraftTable({ "b.js": "1" });
      const edits = asTiming([
        { kind: "write", path: "a.js", contents: "1" },
        { kind: "rename", from: "a.js", to: "b.js" },
        { kind: "write", path: "b.js", contents: "2" },
        { kind: "create-directory", path: "empty" },
        { kind: "remove", path: "none.js" },
      ]);

      expect(replayDraftEdits(readBeforeRename, edits).files).toStrictEqual({ "b.js": "2" });
      expect(replayDraftEdits(readAfterRename, edits).files).toStrictEqual({ "b.js": "2" });
      expect(replayDraftEdits(readAfterRename, edits).directories.has("empty")).toBe(true);
    });

    it("すでに移動済みの rename だけのときは何もしない", () => {
      const alreadyMoved = createDraftTable({ "b.js": "1" });
      const result = replayDraftEdits(
        alreadyMoved,
        asTiming([{ kind: "rename", from: "a.js", to: "b.js" }]),
      );
      expect(result.files).toStrictEqual({ "b.js": "1" });
    });

    it("不変条件 I4: ディレクトリと同じパスへ write されても例外を投げずディレクトリを消さない", () => {
      const table = createDraftTable({ "x/a.js": "1" });
      const result = replayDraftEdits(table, [
        { edit: { kind: "write", path: "x", contents: "file" }, timing: "pending" },
      ]);
      expect(result.files).toStrictEqual({ "x/a.js": "1" });
      expect(result.directories.has("x")).toBe(true);
    });

    it("決定 5: 未完了の rename で変更先に別のファイルがあれば上書きせず両方残す", () => {
      const table = createDraftTable({ "a.js": "from-a", "b.js": "existing-b" });
      const result = replayDraftEdits(table, [
        { edit: { kind: "rename", from: "a.js", to: "b.js" }, timing: "pending" },
      ]);
      expect(result.files).toStrictEqual({ "a.js": "from-a", "b.js": "existing-b" });
    });

    it("決定 6: 未完了の rename の前の未完了 write は、rename が成功したとみなして新しい名前へ書く", () => {
      const table = createDraftTable({ "a.js": "orig" });
      const result = replayDraftEdits(table, [
        { edit: { kind: "write", path: "a.js", contents: "edited" }, timing: "pending" },
        { edit: { kind: "rename", from: "a.js", to: "b.js" }, timing: "pending" },
      ]);
      expect(result.files).toStrictEqual({ "b.js": "edited" });
    });

    it("editPaths は各操作の対象パスを返す", () => {
      expect(editPaths({ kind: "write", path: "a.js", contents: "" })).toStrictEqual(["a.js"]);
      expect(editPaths({ kind: "create-directory", path: "dir" })).toStrictEqual(["dir"]);
      expect(editPaths({ kind: "remove", path: "dir" })).toStrictEqual(["dir"]);
      expect(editPaths({ kind: "rename", from: "a.js", to: "b.js" })).toStrictEqual([
        "a.js",
        "b.js",
      ]);
    });

    it("組み合わせの全探索（長さ 4 まで）で不変条件 I1〜I5 と例外なしを満たす", () => {
      const PATHS = ["a", "a/x", "b", "b/x"] as const;
      const INITIAL_TABLES: readonly DraftTable[] = [
        createDraftTable({ "a/x": "init-ax", "b/x": "init-bx" }),
        createDraftTable({ a: "init-a", b: "init-b" }),
      ];

      const existsAny = (table: DraftTable, path: string) =>
        Object.hasOwn(table.files, path) || table.directories.has(path);

      const parentDirOf = (path: string) => {
        const at = path.lastIndexOf("/");
        return at === -1 ? "" : path.slice(0, at);
      };

      const applyStrict = (table: DraftTable, edit: DraftEdit): DraftTable | undefined => {
        try {
          switch (edit.kind) {
            case "write": {
              const parent = parentDirOf(edit.path);
              if (parent !== "" && !table.directories.has(parent)) return undefined;
              return writeDraftFile(table, edit.path, edit.contents).table;
            }
            case "create-directory": {
              const parent = parentDirOf(edit.path);
              if (parent !== "" && !table.directories.has(parent)) return undefined;
              if (existsAny(table, edit.path)) return undefined;
              return createDraftDirectory(table, edit.path).table;
            }
            case "rename": {
              const toParent = parentDirOf(edit.to);
              if (toParent !== "" && !table.directories.has(toParent)) return undefined;
              if (!existsAny(table, edit.from) || existsAny(table, edit.to)) return undefined;
              return renameDraftPath(table, edit.from, edit.to).table;
            }
            case "remove":
              if (!existsAny(table, edit.path)) return undefined;
              return removeDraftPath(table, edit.path).table;
          }
        } catch {
          return undefined;
        }
      };

      const applySubset = (
        initial: DraftTable,
        edits: readonly RecordedDraftEdit[],
        include: (timing: DraftEditTiming) => boolean,
      ): DraftTable | undefined => {
        let current = initial;
        for (const item of edits) {
          if (!include(item.timing)) continue;
          const next = applyStrict(current, item.edit);
          if (!next) return undefined;
          current = next;
        }
        return current;
      };

      const uiActions = (table: DraftTable, step: number): DraftEdit[] => {
        const actions: DraftEdit[] = [];
        for (const path of PATHS) {
          const write: DraftEdit = { kind: "write", path, contents: `v${step}` };
          if (applyStrict(table, write)) actions.push(write);
          const mkdir: DraftEdit = { kind: "create-directory", path };
          if (applyStrict(table, mkdir)) actions.push(mkdir);
          const remove: DraftEdit = { kind: "remove", path };
          if (applyStrict(table, remove)) actions.push(remove);
        }
        for (const from of PATHS) {
          for (const to of PATHS) {
            if (from === to) continue;
            const rename: DraftEdit = { kind: "rename", from, to };
            if (applyStrict(table, rename)) actions.push(rename);
          }
        }
        return actions;
      };

      const sameTable = (a: DraftTable, b: DraftTable): boolean => {
        const aKeys = Object.keys(a.files).sort();
        const bKeys = Object.keys(b.files).sort();
        if (aKeys.length !== bKeys.length) return false;
        if (!aKeys.every((key, i) => key === bKeys[i] && a.files[key] === b.files[key])) {
          return false;
        }
        if (a.directories.size !== b.directories.size) return false;
        for (const dir of a.directories) {
          if (!b.directories.has(dir)) return false;
        }
        return true;
      };

      const TIMING_ORDER: Record<DraftEditTiming, number> = {
        "before-read": 0,
        "during-read": 1,
        pending: 2,
      };

      const timingsValid = (edits: readonly RecordedDraftEdit[]): boolean => {
        for (let i = 0; i < edits.length; i++) {
          const a = edits[i];
          if (!a) continue;
          const aPaths = editPaths(a.edit);
          for (let j = i + 1; j < edits.length; j++) {
            const b = edits[j];
            if (!b) continue;
            if (a.edit.kind === "write") {
              if (
                b.edit.kind === "write" &&
                b.edit.path === a.edit.path &&
                TIMING_ORDER[a.timing] > TIMING_ORDER[b.timing]
              ) {
                return false;
              }
              continue;
            }
            const bPaths = editPaths(b.edit);
            const overlaps = aPaths.some((ap) =>
              bPaths.some((bp) => ap === bp || ap.startsWith(`${bp}/`) || bp.startsWith(`${ap}/`)),
            );
            if (overlaps && TIMING_ORDER[a.timing] > TIMING_ORDER[b.timing]) return false;
          }
        }
        return true;
      };

      const hasStructuralUnsettled = (edits: readonly RecordedDraftEdit[]): boolean =>
        edits.some(({ edit, timing }) => edit.kind !== "write" && timing !== "before-read");

      const hasUnappliedRemoveFollowedByOverlap = (
        edits: readonly RecordedDraftEdit[],
        variant: "before-only" | "with-during",
      ): boolean => {
        for (let i = 0; i < edits.length; i++) {
          const item = edits[i];
          if (!item || item.edit.kind !== "remove") continue;
          const alreadyApplied =
            variant === "before-only" ? item.timing === "before-read" : item.timing !== "pending";
          if (alreadyApplied) continue;
          const target = item.edit.path;
          for (let j = i + 1; j < edits.length; j++) {
            const next = edits[j];
            if (!next || next.edit.kind === "remove") continue;
            const nextPaths = next.edit.kind === "rename" ? [next.edit.to] : [next.edit.path];
            if (
              nextPaths.some(
                (p) => p === target || p.startsWith(`${target}/`) || target.startsWith(`${p}/`),
              )
            ) {
              return true;
            }
          }
        }
        return false;
      };

      const hasUnsettledSelfNestingRename = (edits: readonly RecordedDraftEdit[]): boolean => {
        for (let i = 0; i < edits.length; i++) {
          const item = edits[i];
          if (!item || item.timing === "before-read" || item.edit.kind !== "rename") continue;
          const { from } = item.edit;
          let dest = item.edit.to;
          for (let j = i + 1; j < edits.length; j++) {
            const next = edits[j];
            if (!next || next.edit.kind !== "rename") continue;
            if (dest === next.edit.from || dest.startsWith(`${next.edit.from}/`)) {
              dest =
                dest === next.edit.from
                  ? next.edit.to
                  : `${next.edit.to}${dest.slice(next.edit.from.length)}`;
            }
          }
          if (dest.startsWith(`${from}/`)) return true;
        }
        return false;
      };

      const isTouchedByRemoveOrMove = (path: string, edits: readonly DraftEdit[]): boolean =>
        edits.some((edit) => {
          if (edit.kind === "remove") {
            return path === edit.path || path.startsWith(`${edit.path}/`);
          }
          if (edit.kind === "rename") {
            return path === edit.from || path.startsWith(`${edit.from}/`);
          }
          return false;
        });

      const ALL_TIMINGS: readonly DraftEditTiming[] = ["before-read", "during-read", "pending"];
      let sequenceCount = 0;
      let checkedCases = 0;
      let exactCheckedCases = 0;

      const checkSequence = (
        initial: DraftTable,
        edits: readonly DraftEdit[],
        expected: DraftTable,
      ) => {
        sequenceCount += 1;
        const n = edits.length;
        const timings: DraftEditTiming[] = Array.from({ length: n }, () => "pending");
        const enumerateTimings = (index: number) => {
          if (index === n) {
            const recorded: RecordedDraftEdit[] = edits.map((edit, i) => ({
              edit,
              timing: timings[i] ?? "pending",
            }));
            if (!timingsValid(recorded)) return;
            const beforeOnly = applySubset(initial, recorded, (t) => t === "before-read");
            const withDuring = applySubset(initial, recorded, (t) => t !== "pending");
            if (!beforeOnly || !withDuring) return;

            for (const [variant, inputTable] of [
              ["before-only", beforeOnly],
              ["with-during", withDuring],
            ] as const) {
              checkedCases += 1;
              const actual = replayDraftEdits(inputTable, recorded);
              for (const initialFile of Object.keys(initial.files)) {
                if (!isTouchedByRemoveOrMove(initialFile, edits)) {
                  expect(Object.hasOwn(actual.files, initialFile)).toBe(true);
                }
              }
              const skipAmbiguousStructural =
                hasUnappliedRemoveFollowedByOverlap(recorded, variant) ||
                hasUnsettledSelfNestingRename(recorded);
              if (!hasStructuralUnsettled(recorded) || !skipAmbiguousStructural) {
                exactCheckedCases += 1;
                if (!sameTable(actual, expected)) {
                  const summary = recorded
                    .map(({ edit, timing }) =>
                      edit.kind === "rename"
                        ? `${edit.kind}(${edit.from}->${edit.to})@${timing}`
                        : `${edit.kind}(${edit.path})@${timing}`,
                    )
                    .join(", ");
                  expect({
                    variant,
                    summary,
                    actualFiles: actual.files,
                    actualDirs: [...actual.directories].sort(),
                  }).toStrictEqual({
                    variant,
                    summary,
                    actualFiles: expected.files,
                    actualDirs: [...expected.directories].sort(),
                  });
                }
              }
            }
            return;
          }
          for (const timing of ALL_TIMINGS) {
            timings[index] = timing;
            enumerateTimings(index + 1);
          }
        };
        enumerateTimings(0);
      };

      const explore = (
        initial: DraftTable,
        current: DraftTable,
        edits: DraftEdit[],
        maxLength: number,
      ) => {
        if (edits.length > 0) checkSequence(initial, edits, current);
        if (edits.length === maxLength) return;
        for (const action of uiActions(current, edits.length + 1)) {
          const next = applyStrict(current, action);
          if (!next) continue;
          edits.push(action);
          explore(initial, next, edits, maxLength);
          edits.pop();
        }
      };

      for (const initial of INITIAL_TABLES) {
        explore(initial, initial, [], 4);
      }

      expect(sequenceCount).toBeGreaterThan(2_000);
      expect(checkedCases).toBeGreaterThan(100_000);
      expect(exactCheckedCases).toBeGreaterThan(100_000);
    });
  });
});
