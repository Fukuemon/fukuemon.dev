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

    it("editPaths と editsOverlap は各操作の対象パスと重なりを返す", () => {
      expect(editPaths({ kind: "write", path: "a.js", contents: "" })).toStrictEqual(["a.js"]);
      expect(editPaths({ kind: "create-directory", path: "dir" })).toStrictEqual(["dir"]);
      expect(editPaths({ kind: "remove", path: "dir" })).toStrictEqual(["dir"]);
      expect(editPaths({ kind: "rename", from: "a.js", to: "b.js" })).toStrictEqual([
        "a.js",
        "b.js",
      ]);
      expect(
        editsOverlap(
          { kind: "rename", from: "a.js", to: "lib/a.js" },
          { kind: "remove", path: "lib" },
        ),
      ).toBe(true);
      expect(
        editsOverlap(
          { kind: "rename", from: "a.js", to: "lib/a.js" },
          { kind: "rename", from: "b.js", to: "lib/b.js" },
        ),
      ).toBe(false);
    });

    it("applyStructural: create-directory は衝突しないときだけ作り、ファイルやファイル祖先があれば飛ばす", () => {
      const table = createDraftTable({ a: "file-a" });
      expect(
        replayDraftEdits(table, [
          { edit: { kind: "create-directory", path: "dir" }, timing: "pending" },
        ]).directories.has("dir"),
      ).toBe(true);
      const sameAsFile = replayDraftEdits(table, [
        { edit: { kind: "create-directory", path: "a" }, timing: "pending" },
      ]);
      expect(sameAsFile.files).toStrictEqual({ a: "file-a" });
      expect(sameAsFile.directories.has("a")).toBe(false);
      const underFile = replayDraftEdits(table, [
        { edit: { kind: "create-directory", path: "a/sub" }, timing: "pending" },
      ]);
      expect(underFile.files).toStrictEqual({ a: "file-a" });
      expect(underFile.directories.has("a/sub")).toBe(false);
    });

    it("applyStructural: remove は対象そのものか配下への後の書き込みが無ければ消し、before-read を含む後の書き込みがあれば取りやめる", () => {
      const table = createDraftTable({ "dir/a.js": "A", "dir/b.js": "B", "keep.js": "K" });
      expect(
        replayDraftEdits(table, [{ edit: { kind: "remove", path: "dir" }, timing: "pending" }])
          .files,
      ).toStrictEqual({ "keep.js": "K" });

      expect(
        replayDraftEdits(table, [
          { edit: { kind: "remove", path: "dir" }, timing: "pending" },
          { edit: { kind: "write", path: "dir/a.js", contents: "edited" }, timing: "pending" },
        ]).files,
      ).toStrictEqual({ "dir/a.js": "edited", "dir/b.js": "B", "keep.js": "K" });

      expect(
        replayDraftEdits(table, [
          { edit: { kind: "remove", path: "dir" }, timing: "during-read" },
          {
            edit: { kind: "write", path: "dir/a.js", contents: "recreated" },
            timing: "before-read",
          },
        ]).files,
      ).toStrictEqual({ "dir/a.js": "A", "dir/b.js": "B", "keep.js": "K" });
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
      expect(result.files).toStrictEqual({ "a.js": "edited", "b/x.js": "X" });
      expect(result.directories.has("b")).toBe(true);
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
      expect(replayDraftEdits(createDraftTable({ a: "A" }), edits).files).toStrictEqual({
        a: "new",
        b: "A",
      });
      expect(replayDraftEdits(createDraftTable({ b: "A" }), edits).files).toStrictEqual({
        a: "new",
        b: "A",
      });
    });

    it("imo-1（一時名を使う入れ替え）: a->t と b->a が前に完了し、t->b が読み込み中に終わり b へ書いても中身を失わない", () => {
      const edits: RecordedDraftEdit[] = [
        { edit: { kind: "rename", from: "a", to: "t" }, timing: "before-read" },
        { edit: { kind: "rename", from: "b", to: "a" }, timing: "before-read" },
        { edit: { kind: "rename", from: "t", to: "b" }, timing: "during-read" },
        { edit: { kind: "write", path: "b", contents: "new" }, timing: "during-read" },
      ];
      expect(replayDraftEdits(createDraftTable({ a: "B", t: "A" }), edits).files).toStrictEqual({
        a: "B",
        b: "new",
      });
      expect(replayDraftEdits(createDraftTable({ a: "B", b: "A" }), edits).files).toStrictEqual({
        a: "B",
        b: "new",
      });
    });

    it("ディレクトリ内の未完了の書き込みの後にディレクトリを移し、空いた元のパスに同名ファイルを作っても、移動先へ入力が残る", () => {
      const table = createDraftTable({ "t/x": "init-ax", a: "new-file" });
      for (const renameTiming of ["during-read", "pending"] as const) {
        const result = replayDraftEdits(table, [
          { edit: { kind: "write", path: "a/x", contents: "edited" }, timing: "pending" },
          { edit: { kind: "rename", from: "a", to: "t" }, timing: renameTiming },
          { edit: { kind: "write", path: "a", contents: "new-file" }, timing: "before-read" },
        ]);
        expect(result.files).toStrictEqual({ "t/x": "edited", a: "new-file" });
      }
    });

    it("実行環境の状態を模した全探索で、P1 と同名作成の断りの下で例外無し・触れていないファイルの保持・中身保持・期待表一致を満たす", () => {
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

      /**
       * 渡す側（workspace-files.adapter）で断る条件と同一パス書き込みの直列性を満たすか。
       * - P1: during-read か pending の構造操作より後に、パスの重なる構造操作は無い。
       * - 同一パス書き込みの直列性: 同じパスへの書き込みは完了順・反映有無が逆転しない。
       * - 規則 1: 未完了（during-read か pending）の rename.to / create-directory.path と同じパスへの新規ファイル作成は断る。
       * - 規則 2: 未完了（during-read か pending）の新規ファイル作成と同じパスへの create-directory は断る。
       */
      const canAppend = (
        prevEdits: readonly DraftEdit[],
        prevStates: readonly ExecutionState[],
        prevIsNewFile: readonly boolean[],
        nextEdit: DraftEdit,
        nextState: ExecutionState,
        nextIsNewFile: boolean,
      ): boolean => {
        for (let i = 0; i < prevEdits.length; i++) {
          const prevEdit = prevEdits[i];
          const prevState = prevStates[i];
          if (!prevEdit || !prevState) continue;
          if (prevEdit.kind === "write") {
            if (nextEdit.kind === "write" && nextEdit.path === prevEdit.path) {
              if (TIMING_ORDER[prevState.timing] > TIMING_ORDER[nextState.timing]) return false;
              if (!prevState.applied && nextState.applied) return false;
            }
            if (
              nextEdit.kind === "create-directory" &&
              prevIsNewFile[i] &&
              prevState.timing !== "before-read" &&
              nextEdit.path === prevEdit.path
            ) {
              return false;
            }
            continue;
          }
          if (
            nextEdit.kind !== "write" &&
            prevState.timing !== "before-read" &&
            editsOverlap(prevEdit, nextEdit)
          ) {
            return false;
          }
          if (
            nextEdit.kind === "write" &&
            nextIsNewFile &&
            prevState.timing !== "before-read" &&
            ((prevEdit.kind === "rename" && prevEdit.to === nextEdit.path) ||
              (prevEdit.kind === "create-directory" && prevEdit.path === nextEdit.path))
          ) {
            return false;
          }
        }
        return true;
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

      /** 残る並び 6（F5）: 未反映の書き込みの後に、移動先がその書き込みパスと重なる rename がある場合。 */
      const isRemainingPatternF5 = (
        edits: readonly DraftEdit[],
        states: readonly ExecutionState[],
      ): boolean => {
        for (let i = 0; i < edits.length; i++) {
          const write = edits[i];
          const sw = states[i];
          if (!write || !sw || write.kind !== "write" || sw.applied) continue;
          for (let j = i + 1; j < edits.length; j++) {
            const rename = edits[j];
            if (
              rename?.kind === "rename" &&
              (isWithinPath(write.path, rename.to) || isWithinPath(rename.to, write.path))
            ) {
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
        const allowMissingFromF5 = isRemainingPatternF5(edits, states);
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

          if (!allowMissingFromF5) {
            const actualValues = new Set(Object.values(actual.files));
            for (const content of expectedContents) {
              if (!actualValues.has(content)) {
                expect(
                  actualValues.has(content),
                  `${formatCase(edits, states, variant)} missing=${content} actual=${JSON.stringify(actual.files)}`,
                ).toBe(true);
              }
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
      ) => {
        if (edits.length > 0) {
          verifyCase(initial, edits, states, visibleTable);
        }
        if (edits.length === maxLength) return;

        const actions = uiActions(visibleTable, paths, edits.length + 1);
        for (const action of actions) {
          const isNewFile = action.kind === "write" && !existsAny(visibleTable, action.path);
          for (const state of ALL_STATES) {
            if (!canAppend(edits, states, isNewFiles, action, state, isNewFile)) continue;
            const nextVisible = state.applied ? applyStrict(visibleTable, action) : visibleTable;
            if (!nextVisible) continue;
            edits.push(action);
            states.push(state);
            isNewFiles.push(isNewFile);
            explore(initial, nextVisible, paths, edits, states, isNewFiles, maxLength);
            isNewFiles.pop();
            states.pop();
            edits.pop();
          }
        }
      };

      const flatInitial = createDraftTable({ a: "init-a", b: "init-b" });
      explore(flatInitial, flatInitial, ["a", "b", "t"], [], [], [], 3);
      const nestedInitial = createDraftTable({ "a/x": "init-ax", "b/x": "init-bx" });
      explore(nestedInitial, nestedInitial, ["a", "a/x", "b", "b/x", "t"], [], [], [], 3);

      expect(checkedCases).toBeGreaterThan(150_000);
      expect(exactCheckedCases).toBeGreaterThan(80_000);
      expect(skippedConditionCases + writeOverlapCases).toBeGreaterThan(0);
    });
  });
});
