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
  editRefusalOf,
  editsOverlap,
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

const thrownBy = (run: () => unknown): string => {
  try {
    run();
    return "例外なし";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

describe("draft-table.logic", () => {
  it("初期ファイルと追加ディレクトリから表を作り、親ディレクトリを補う", () => {
    const table = createDraftTable({ "src/index.js": "a" }, ["empty/nested", ""]);
    expect([table.files, [...table.directories].sort()]).toStrictEqual([
      { "src/index.js": "a" },
      ["empty", "empty/nested", "src"],
    ]);
  });

  it("exists と read でファイルとディレクトリを調べ、親や対象が無いときは失敗する", () => {
    const table = createDraftTable({ "src/a.js": "hello" }, ["empty"]);
    expect([
      existsInDraft(table, "src/a.js"),
      existsInDraft(table, "empty"),
      existsInDraft(table, "src/b.js"),
      readDraftFile(table, "src/a.js"),
      thrownBy(() => existsInDraft(table, "missing/a.js")),
      thrownBy(() => readDraftFile(table, "missing.js")),
    ]).toStrictEqual([
      true,
      true,
      false,
      "hello",
      expect.stringContaining("ENOENT"),
      expect.stringContaining("ENOENT"),
    ]);
  });

  it("ファイルとディレクトリの作成で、種別が衝突するときは失敗する", () => {
    const table = createDraftTable({ "src/a.js": "1" });
    expect([
      thrownBy(() => writeDraftFile(table, "src", "x")),
      thrownBy(() => writeDraftFile(table, "src/a.js/child.js", "x")),
      thrownBy(() => createDraftDirectory(table, "src/a.js")),
      thrownBy(() => createDraftDirectory(table, "src/a.js/sub")),
      createDraftDirectory(table, "src").changed,
    ]).toStrictEqual([
      expect.stringContaining("EISDIR"),
      expect.stringContaining("ENOTDIR"),
      expect.stringContaining("EEXIST"),
      expect.stringContaining("ENOTDIR"),
      [],
    ]);
  });

  it("ファイルとディレクトリの名前を変え、不正な移動は失敗する", () => {
    const initial = createDraftTable({ "src/a.js": "1", "src/sub/b.js": "2" }, ["empty"]);
    const movedFile = renameDraftPath(initial, "src/a.js", "lib/a.js");

    const movedDir = renameDraftPath(initial, "src", "app");
    expect([
      movedFile.table.files,
      movedFile.changed,
      movedDir.table.files,
      movedDir.table.directories.has("app/sub"),
      movedDir.table.directories.has("src"),
      renameDraftPath(initial, "src/a.js", "src/a.js").changed,
      thrownBy(() => renameDraftPath(initial, "none.js", "x.js")),
      thrownBy(() => renameDraftPath(initial, "src", "src/nested")),
      thrownBy(() => renameDraftPath(initial, "empty", "src/a.js/x")),
      thrownBy(() => renameDraftPath(initial, "src/a.js", "empty")),
      thrownBy(() => renameDraftPath(initial, "empty", "src/a.js")),
      thrownBy(() => renameDraftPath(initial, "empty", "src")),
    ]).toStrictEqual([
      { "lib/a.js": "1", "src/sub/b.js": "2" },
      ["src/a.js", "lib/a.js"],
      { "app/a.js": "1", "app/sub/b.js": "2" },
      true,
      false,
      [],
      expect.stringContaining("ENOENT"),
      expect.stringContaining("EINVAL"),
      expect.stringContaining("ENOTDIR"),
      expect.stringContaining("EISDIR"),
      expect.stringContaining("ENOTDIR"),
      expect.stringContaining("ENOTEMPTY"),
    ]);
  });

  it("ファイルを消しても親のディレクトリは残り、ディレクトリを消すと配下も消える", () => {
    const initial = createDraftTable({ "src/a.js": "1", "src/sub/b.js": "2" });
    const removedFile = removeDraftPath(initial, "src/sub/b.js");
    const observed1 = removedFile.table.files;
    const observed2 = removedFile.table.directories.has("src/sub");

    const removedDir = removeDraftPath(initial, "src");

    expect([
      observed1,
      observed2,
      removedDir.table.files,
      [...removedDir.table.directories],
      removeDraftPath(initial, "missing").changed,
    ]).toStrictEqual([{ "src/a.js": "1" }, true, {}, [], []]);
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
    expect([
      entries,
      sameFileTree(entries, [...entries]),
      sameFileTree(entries, entries.slice(1)),
    ]).toStrictEqual([
      [
        { path: "node_modules", kind: "directory" },
        { path: "node_modules/@scope", kind: "directory" },
        { path: "node_modules/@scope/lib", kind: "directory" },
        { path: "node_modules/pkg", kind: "directory" },
        { path: "src", kind: "directory" },
        { path: "src/a.js", kind: "file" },
        { path: "src/b.js", kind: "file" },
        { path: "index.js", kind: "file" },
      ],
      true,
      false,
    ]);
  });

  describe("diffDraftTables", () => {
    it("差が無いときは空を返す", () => {
      const a = createDraftTable({ "index.js": "a" }, ["empty"]);
      const diff = diffDraftTables(a, createDraftTable({ "index.js": "a" }, ["empty"]));
      expect([isDraftDiffEmpty(diff), diff]).toStrictEqual([
        true,
        { remove: [], directories: [], files: [] },
      ]);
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
      expect([
        replayDraftEdits(readBeforeRename, edits).files,
        replayDraftEdits(readAfterRename, edits).files,
        replayDraftEdits(readAfterRename, edits).directories.has("empty"),
      ]).toStrictEqual([{ "b.js": "2" }, { "b.js": "2" }, true]);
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
      expect([result.files, result.directories.has("x")]).toStrictEqual([{ "x/a.js": "1" }, true]);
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

    it("editPaths と editsOverlap は各操作の対象パスと重なりを返す", () => {
      expect([
        editPaths({ kind: "write", path: "a.js", contents: "" }),
        editPaths({ kind: "create-directory", path: "dir" }),
        editPaths({ kind: "remove", path: "dir" }),
        editPaths({ kind: "rename", from: "a.js", to: "b.js" }),
        editsOverlap(
          { kind: "rename", from: "a.js", to: "lib/a.js" },
          { kind: "remove", path: "lib" },
        ),
        editsOverlap(
          { kind: "rename", from: "a.js", to: "lib/a.js" },
          { kind: "rename", from: "b.js", to: "lib/b.js" },
        ),
      ]).toStrictEqual([["a.js"], ["dir"], ["dir"], ["a.js", "b.js"], true, false]);
    });

    it("applyStructural: create-directory は衝突しないときだけ作り、ファイルやファイル祖先があれば飛ばす", () => {
      const table = createDraftTable({ a: "file-a" });
      const observed1 = replayDraftEdits(table, [
        { edit: { kind: "create-directory", path: "dir" }, timing: "pending" },
      ]).directories.has("dir");
      const sameAsFile = replayDraftEdits(table, [
        { edit: { kind: "create-directory", path: "a" }, timing: "pending" },
      ]);
      const observed2 = sameAsFile.files;
      const observed3 = sameAsFile.directories.has("a");
      const underFile = replayDraftEdits(table, [
        { edit: { kind: "create-directory", path: "a/sub" }, timing: "pending" },
      ]);
      expect([
        observed1,
        observed2,
        observed3,
        underFile.files,
        underFile.directories.has("a/sub"),
      ]).toStrictEqual([true, { a: "file-a" }, false, { a: "file-a" }, false]);
    });

    it("applyStructural: remove は対象そのものか配下への後の書き込みが無ければ消し、before-read を含む後の書き込みがあれば取りやめる", () => {
      const table = createDraftTable({ "dir/a.js": "A", "dir/b.js": "B", "keep.js": "K" });

      expect([
        replayDraftEdits(table, [{ edit: { kind: "remove", path: "dir" }, timing: "pending" }])
          .files,
        replayDraftEdits(table, [
          { edit: { kind: "remove", path: "dir" }, timing: "pending" },
          { edit: { kind: "write", path: "dir/a.js", contents: "edited" }, timing: "pending" },
        ]).files,
        replayDraftEdits(table, [
          { edit: { kind: "remove", path: "dir" }, timing: "during-read" },
          {
            edit: { kind: "write", path: "dir/a.js", contents: "recreated" },
            timing: "before-read",
          },
        ]).files,
      ]).toStrictEqual([
        { "keep.js": "K" },
        { "dir/a.js": "edited", "dir/b.js": "B", "keep.js": "K" },
        { "dir/a.js": "A", "dir/b.js": "B", "keep.js": "K" },
      ]);
    });

    it("imo-2（ファイル）: 未完了の書き込みと名前変更で変更先に別のファイルがあるときは、元の名前に入力を入れて両方残す", () => {
      const table = createDraftTable({ "a.js": "A", "b.js": "B" });
      const result = replayDraftEdits(table, [
        { edit: { kind: "write", path: "a.js", contents: "edited" }, timing: "pending" },
        { edit: { kind: "rename", from: "a.js", to: "b.js" }, timing: "pending" },
      ]);
      expect(result.files).toStrictEqual({ "a.js": "edited", "b.js": "B" });
    });

    it("imo-2（ディレクトリ）: 未完了の書き込みと名前変更で変更先にディレクトリがあるときは、元の名前に入力を残す", () => {
      const table = createDraftTable({ "a.js": "A", "b/x.js": "X" });
      const result = replayDraftEdits(table, [
        { edit: { kind: "write", path: "a.js", contents: "edited" }, timing: "pending" },
        { edit: { kind: "rename", from: "a.js", to: "b" }, timing: "pending" },
      ]);
      expect([result.files, result.directories.has("b")]).toStrictEqual([
        { "a.js": "edited", "b/x.js": "X" },
        true,
      ]);
    });

    it("端末が移動先と同名のディレクトリを作り移動元が無いときは、未完了の入力を元のパスへ戻して残す", () => {
      const table = createDraftTable({ "b/a.js": "A" });
      const result = replayDraftEdits(table, [
        { edit: { kind: "write", path: "a.js", contents: "edited" }, timing: "pending" },
        { edit: { kind: "rename", from: "a.js", to: "b" }, timing: "pending" },
      ]);
      expect(result.files).toStrictEqual({ "a.js": "edited", "b/a.js": "A" });
    });

    it("問い 3（F2）: 元の名前と新しい名前の両方があるときは、未完了の入力を元の名前に入れる", () => {
      const table = createDraftTable({ "a.js": "from-terminal", "b.js": "A" });
      const result = replayDraftEdits(table, [
        { edit: { kind: "write", path: "a.js", contents: "edited" }, timing: "pending" },
        { edit: { kind: "rename", from: "a.js", to: "b.js" }, timing: "pending" },
      ]);
      expect(result.files).toStrictEqual({ "a.js": "edited", "b.js": "A" });
    });

    it("imo-1: remove が前に完了し、rename が読み込み中に終わり元のパスへ書いても、両方の中身が残る", () => {
      const edits: RecordedDraftEdit[] = [
        { edit: { kind: "remove", path: "b" }, timing: "before-read" },
        { edit: { kind: "rename", from: "a", to: "b" }, timing: "during-read" },
        { edit: { kind: "write", path: "a", contents: "new" }, timing: "during-read" },
      ];
      expect([
        replayDraftEdits(createDraftTable({ a: "A" }), edits).files,
        replayDraftEdits(createDraftTable({ b: "A" }), edits).files,
      ]).toStrictEqual([
        {
          a: "new",
          b: "A",
        },
        {
          a: "new",
          b: "A",
        },
      ]);
    });

    it("imo-1（一時名を使う入れ替え）: a->t と b->a が前に完了し、t->b が読み込み中に終わり b へ書いても中身を失わない", () => {
      const edits: RecordedDraftEdit[] = [
        { edit: { kind: "rename", from: "a", to: "t" }, timing: "before-read" },
        { edit: { kind: "rename", from: "b", to: "a" }, timing: "before-read" },
        { edit: { kind: "rename", from: "t", to: "b" }, timing: "during-read" },
        { edit: { kind: "write", path: "b", contents: "new" }, timing: "during-read" },
      ];
      expect([
        replayDraftEdits(createDraftTable({ a: "B", t: "A" }), edits).files,
        replayDraftEdits(createDraftTable({ a: "B", b: "A" }), edits).files,
      ]).toStrictEqual([
        {
          a: "B",
          b: "new",
        },
        {
          a: "B",
          b: "new",
        },
      ]);
    });

    it("editRefusalOf は、移して空いた名前を、移動が未完了の間は新しいファイルに使わせない", () => {
      const moved: DraftEdit = { kind: "rename", from: "a", to: "t" };
      const next = { edit: { kind: "write", path: "a", contents: "" }, isNewFile: true } as const;
      const previous = (timing: DraftEditTiming) => [{ edit: moved, timing, isNewFile: false }];
      expect([
        editRefusalOf(previous("pending"), next, false),
        editRefusalOf(previous("during-read"), next, true),
        editRefusalOf(previous("before-read"), next, true),
        editRefusalOf(previous("pending"), { ...next, isNewFile: false }, true),
      ]).toStrictEqual(["pending", "reading", undefined, undefined]);
    });

    describe("実行環境の状態を模した全探索（断る条件の下で、例外無し・触れていないファイルの保持・中身保持・期待表一致）", () => {
      type ExecutionState = {
        timing: DraftEditTiming;
        applied: boolean;
      };

      const ALL_STATES: readonly ExecutionState[] = [
        { timing: "before-read", applied: true },
        { timing: "during-read", applied: true },
        { timing: "during-read", applied: false },
        { timing: "pending", applied: true },
        { timing: "pending", applied: false },
      ];

      const TIMING_ORDER: Record<DraftEditTiming, number> = {
        "before-read": 0,
        "during-read": 1,
        pending: 2,
      };

      const existsAny = (table: DraftTable, path: string) =>
        Object.hasOwn(table.files, path) || table.directories.has(path);

      const parentDirOf = (path: string) => {
        const at = path.lastIndexOf("/");
        return at === -1 ? "" : path.slice(0, at);
      };

      const isWithinPath = (path: string, base: string) =>
        path === base || path.startsWith(`${base}/`);

      const remapPath = (path: string, from: string, to: string) =>
        isWithinPath(path, from) ? (path === from ? to : `${to}${path.slice(from.length)}`) : path;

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

      const uiActions = (
        table: DraftTable,
        paths: readonly string[],
        step: number,
      ): DraftEdit[] => {
        const actions: DraftEdit[] = [];
        for (const path of paths) {
          const write: DraftEdit = { kind: "write", path, contents: `v${step}` };
          if (applyStrict(table, write)) actions.push(write);
          const mkdir: DraftEdit = { kind: "create-directory", path };
          if (applyStrict(table, mkdir)) actions.push(mkdir);
          const remove: DraftEdit = { kind: "remove", path };
          if (applyStrict(table, remove)) actions.push(remove);
        }
        for (const from of paths) {
          for (const to of paths) {
            if (from === to) continue;
            const rename: DraftEdit = { kind: "rename", from, to };
            if (applyStrict(table, rename)) actions.push(rename);
          }
        }
        return actions;
      };

      const sameFiles = (
        a: Readonly<Record<string, string>>,
        b: Readonly<Record<string, string>>,
      ): boolean => {
        const aKeys = Object.keys(a).sort();
        const bKeys = Object.keys(b).sort();
        if (aKeys.length !== bKeys.length) return false;
        return aKeys.every((key, i) => key === bKeys[i] && a[key] === b[key]);
      };

      const sameTable = (a: DraftTable, b: DraftTable): boolean => {
        if (!sameFiles(a.files, b.files)) return false;
        if (a.directories.size !== b.directories.size) return false;
        for (const dir of a.directories) {
          if (!b.directories.has(dir)) return false;
        }
        return true;
      };

      /** 同じパスの書き込みの直列性と、渡す側が使う editRefusalOf の断る条件を満たすか。 */
      const canAppend = (
        prevEdits: readonly DraftEdit[],
        prevStates: readonly ExecutionState[],
        prevIsNewFile: readonly boolean[],
        nextEdit: DraftEdit,
        nextState: ExecutionState,
        nextIsNewFile: boolean,
      ): boolean => {
        const previous = prevEdits.map((edit, i) => ({
          edit,
          timing: prevStates[i]?.timing ?? ("pending" as const),
          isNewFile: prevIsNewFile[i] ?? false,
        }));
        const next = { edit: nextEdit, isNewFile: nextIsNewFile };
        if (editRefusalOf(previous, next, false) !== undefined) return false;
        return prevEdits.every((prevEdit, i) => {
          const prevState = prevStates[i];
          if (!prevState || prevEdit.kind !== "write" || nextEdit.kind !== "write") return true;
          if (nextEdit.path !== prevEdit.path) return true;
          if (TIMING_ORDER[prevState.timing] > TIMING_ORDER[nextState.timing]) return false;
          return prevState.applied || !nextState.applied;
        });
      };

      const applyRemainingInOrder = (
        inputTable: DraftTable,
        edits: readonly DraftEdit[],
        states: readonly ExecutionState[],
      ): DraftTable | undefined => {
        let current = inputTable;
        for (let i = 0; i < edits.length; i++) {
          const edit = edits[i];
          const state = states[i];
          if (!edit || !state || state.applied) continue;
          const next = applyStrict(current, edit);
          if (!next) return undefined;
          current = next;
        }
        return current;
      };

      const hasWriteOverlappingUnsettledStructural = (
        edits: readonly DraftEdit[],
        states: readonly ExecutionState[],
      ): boolean => {
        for (let i = 0; i < edits.length; i++) {
          const a = edits[i];
          const sa = states[i];
          if (!a || !sa) continue;
          for (let j = i + 1; j < edits.length; j++) {
            const b = edits[j];
            const sb = states[j];
            if (!b || !sb) continue;
            if (!editsOverlap(a, b)) continue;
            if (a.kind !== "write" && b.kind === "write" && sa.timing !== "before-read") {
              return true;
            }
            if (a.kind === "write" && b.kind !== "write" && sa.timing !== "before-read") {
              return true;
            }
            if (a.kind === "write" && b.kind !== "write" && sb.timing !== "before-read") {
              return true;
            }
          }
        }
        return false;
      };

      const skipsStructuralByCondition = (
        inputTable: DraftTable,
        edits: readonly DraftEdit[],
        states: readonly ExecutionState[],
      ): boolean => {
        for (let i = 0; i < edits.length; i++) {
          const edit = edits[i];
          const state = states[i];
          if (!edit || !state || state.timing === "before-read" || state.applied) continue;
          if (edit.kind === "remove") {
            for (let j = i + 1; j < edits.length; j++) {
              const next = edits[j];
              if (next?.kind === "write" && isWithinPath(next.path, edit.path)) return true;
            }
          }
          if (edit.kind === "rename") {
            if (!existsAny(inputTable, edit.from) || existsAny(inputTable, edit.to)) return true;
          }
        }
        return false;
      };

      const isTouchedByAnyEdit = (path: string, edits: readonly DraftEdit[]): boolean =>
        edits.some((edit) =>
          editPaths(edit).some(
            (ep) => path === ep || path.startsWith(`${ep}/`) || ep.startsWith(`${path}/`),
          ),
        );

      const computeExpectedContents = (
        initial: DraftTable,
        edits: readonly DraftEdit[],
        states: readonly ExecutionState[],
      ): Set<string> => {
        const items: {
          content: string;
          visiblePath: string;
          idealPath: string;
          dropped: boolean;
        }[] = [];
        for (const [p, c] of Object.entries(initial.files)) {
          items.push({ content: c, visiblePath: p, idealPath: p, dropped: false });
        }
        for (let i = 0; i < edits.length; i++) {
          const edit = edits[i];
          const st = states[i];
          if (!edit || !st) continue;
          if (edit.kind === "write") {
            for (const item of items) {
              if (
                !item.dropped &&
                (item.visiblePath === edit.path || item.idealPath === edit.path)
              ) {
                item.dropped = true;
              }
            }
            items.push({
              content: edit.contents,
              visiblePath: edit.path,
              idealPath: edit.path,
              dropped: false,
            });
          } else if (edit.kind === "rename") {
            for (const item of items) {
              if (!item.dropped) {
                if (isWithinPath(item.idealPath, edit.from)) {
                  item.idealPath = remapPath(item.idealPath, edit.from, edit.to);
                }
                if (st.applied && isWithinPath(item.visiblePath, edit.from)) {
                  item.visiblePath = remapPath(item.visiblePath, edit.from, edit.to);
                }
              }
            }
          } else if (edit.kind === "remove") {
            for (const item of items) {
              if (
                !item.dropped &&
                (isWithinPath(item.visiblePath, edit.path) ||
                  isWithinPath(item.idealPath, edit.path))
              ) {
                item.dropped = true;
              }
            }
          }
        }
        const expected = new Set<string>();
        for (const item of items) {
          if (!item.dropped) expected.add(item.content);
        }
        return expected;
      };

      let checkedCases = 0;
      let exactCheckedCases = 0;
      let skippedConditionCases = 0;
      let writeOverlapCases = 0;

      const formatCase = (
        edits: readonly DraftEdit[],
        states: readonly ExecutionState[],
        variant: string,
      ) =>
        `${variant}: ` +
        edits
          .map((edit, i) => {
            const st = states[i];
            const tag = `${st?.timing ?? "?"}:${st?.applied ? "in" : "out"}`;
            return edit.kind === "rename"
              ? `rename(${edit.from}->${edit.to})@${tag}`
              : `${edit.kind}(${edit.path})@${tag}`;
          })
          .join(", ");

      const verifyCase = (
        initial: DraftTable,
        edits: readonly DraftEdit[],
        states: readonly ExecutionState[],
        appliedTable: DraftTable,
      ) => {
        const recorded: RecordedDraftEdit[] = edits.map((edit, i) => ({
          edit,
          timing: states[i]?.timing ?? "pending",
        }));

        const expectedContents = computeExpectedContents(initial, edits, states);
        const writeOverlaps = hasWriteOverlappingUnsettledStructural(edits, states);
        const variants: readonly (readonly [string, DraftTable])[] = [
          ["with-empty-dirs", appliedTable],
          ["without-empty-dirs", createDraftTable(appliedTable.files)],
        ];

        for (const [variant, inputTable] of variants) {
          checkedCases += 1;
          const actual = replayDraftEdits(inputTable, recorded);

          for (const [initialPath, initialContent] of Object.entries(initial.files)) {
            if (
              !isTouchedByAnyEdit(initialPath, edits) &&
              actual.files[initialPath] !== initialContent
            ) {
              expect(actual.files[initialPath], formatCase(edits, states, variant)).toBe(
                initialContent,
              );
            }
          }

          const actualValues = new Set(Object.values(actual.files));
          for (const content of expectedContents) {
            if (!actualValues.has(content)) {
              expect(
                actualValues.has(content),
                `${formatCase(edits, states, variant)} missing=${content} actual=${JSON.stringify(actual.files)}`,
              ).toBe(true);
            }
          }

          const skippedByRule = skipsStructuralByCondition(inputTable, edits, states);
          if (writeOverlaps) {
            writeOverlapCases += 1;
            continue;
          }
          if (skippedByRule) {
            skippedConditionCases += 1;
            continue;
          }

          const expected = applyRemainingInOrder(inputTable, edits, states);
          if (!expected) {
            skippedConditionCases += 1;
            continue;
          }

          exactCheckedCases += 1;
          const matches =
            variant === "with-empty-dirs"
              ? sameTable(actual, expected)
              : sameFiles(actual.files, expected.files);
          if (!matches) {
            expect({
              case: formatCase(edits, states, variant),
              actualFiles: actual.files,
              actualDirs: [...actual.directories].sort(),
            }).toStrictEqual({
              case: formatCase(edits, states, variant),
              actualFiles: expected.files,
              actualDirs: [...expected.directories].sort(),
            });
          }
        }
      };

      const explore = (
        initial: DraftTable,
        visibleTable: DraftTable,
        paths: readonly string[],
        edits: DraftEdit[],
        states: ExecutionState[],
        isNewFiles: boolean[],
        maxLength: number,
        first: number,
      ) => {
        if (edits.length > 0) {
          verifyCase(initial, edits, states, visibleTable);
        }
        if (edits.length === maxLength) return;

        const actions = uiActions(visibleTable, paths, edits.length + 1);
        for (const [index, action] of actions.entries()) {
          if (edits.length === 0 && index !== first) continue;
          const isNewFile = action.kind === "write" && !existsAny(visibleTable, action.path);
          for (const state of ALL_STATES) {
            if (!canAppend(edits, states, isNewFiles, action, state, isNewFile)) continue;
            const nextVisible = state.applied ? applyStrict(visibleTable, action) : visibleTable;
            if (!nextVisible) continue;
            edits.push(action);
            states.push(state);
            isNewFiles.push(isNewFile);
            explore(initial, nextVisible, paths, edits, states, isNewFiles, maxLength, first);
            isNewFiles.pop();
            states.pop();
            edits.pop();
          }
        }
      };

      const LAYOUTS = {
        flat: {
          initial: createDraftTable({ a: "init-a", b: "init-b" }),
          paths: ["a", "b", "t"],
          length: 4,
        },
        nested: {
          initial: createDraftTable({ "a/x": "init-ax", "b/x": "init-bx" }),
          paths: ["a", "a/x", "b", "b/x", "t"],
          length: 3,
        },
      };

      /** 配置ごとの、最初の操作ごとの件数。並びは [確かめた, 期待表と一致を見た, 条件で外した, 書き込みが重なる] である。 */
      const EXPECTED = {
        flat: [
          [182016, 52736, 450, 128830],
          [106790, 43154, 754, 62882],
          [182016, 52736, 450, 128830],
          [106790, 43154, 754, 62882],
          [116434, 43736, 20, 72678],
          [58142, 28606, 1800, 27736],
          [63638, 30076, 150, 33412],
          [63638, 30076, 150, 33412],
        ],
        nested: [
          [10018, 6544, 118, 3356],
          [20122, 7000, 94, 13028],
          [11258, 7122, 704, 3432],
          [10018, 6544, 118, 3356],
          [20122, 7000, 94, 13028],
          [11258, 7122, 704, 3432],
          [10948, 7476, 100, 3372],
          [8100, 6510, 230, 1360],
          [4228, 2572, 56, 1600],
          [6352, 3424, 508, 2420],
          [4228, 2572, 56, 1600],
          [6352, 3424, 508, 2420],
        ],
      };

      it.each(
        (["flat", "nested"] as const).flatMap((name) =>
          EXPECTED[name].map((expected, first) => ({ name, first, expected })),
        ),
      )(
        "$name の最初の操作 $first",
        // constraint: CI の実行環境が遅い回は 1 件が既定の 5 秒を超える
        { timeout: 20_000 },
        ({ name, first, expected }) => {
          checkedCases = 0;
          exactCheckedCases = 0;
          skippedConditionCases = 0;
          writeOverlapCases = 0;
          const { initial, paths, length } = LAYOUTS[name];
          const observed1 = uiActions(initial, paths, 1).length;
          explore(initial, initial, paths, [], [], [], length, first);
          expect([
            observed1,
            [checkedCases, exactCheckedCases, skippedConditionCases, writeOverlapCases],
          ]).toStrictEqual([EXPECTED[name].length, expected]);
        },
      );
    });
  });

  it("__proto__ のキーは、表の作成、名前の変更、削除の後も普通のファイルとして残る", () => {
    const table = createDraftTable(
      Object.fromEntries([
        ["__proto__", "P"],
        ["a", "A"],
      ]),
    );
    const keys = (files: Readonly<Record<string, string>>) =>
      Object.entries(files).sort(([a], [b]) => a.localeCompare(b));
    const observed1 = keys(table.files);
    const observed2 = keys(renameDraftPath(table, "a", "b").table.files);
    const observed3 = keys(renameDraftPath(table, "__proto__", "c").table.files);
    const observed4 = keys(removeDraftPath(table, "a").table.files);
    const inDirectory = createDraftTable({ "d/x": "X" });
    expect([
      observed1,
      observed2,
      observed3,
      observed4,
      keys(renameDraftPath(inDirectory, "d/x", "__proto__").table.files),
    ]).toStrictEqual([
      [
        ["__proto__", "P"],
        ["a", "A"],
      ],
      [
        ["__proto__", "P"],
        ["b", "A"],
      ],
      [
        ["a", "A"],
        ["c", "P"],
      ],
      [["__proto__", "P"]],
      [["__proto__", "X"]],
    ]);
  });
});
