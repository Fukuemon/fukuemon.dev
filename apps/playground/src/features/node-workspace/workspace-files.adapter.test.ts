import { describe, expect, it, vi } from "vitest";

import { createDraftFiles } from "./draft-files.adapter";
import { fakeRuntimeFiles } from "./fake-session.adapter";
import { PREVIOUS_EDIT_PENDING_MESSAGE, RESTART_READING_MESSAGE } from "./messages.logic";
import {
  createWorkspaceFiles,
  fileResetCount,
  isStructuralEditRefusedError,
} from "./workspace-files.adapter";

describe("createWorkspaceFiles", () => {
  it("switchTo で参照を変えずに書き込み先、読み込み先、tree、changes を切り替える", async () => {
    const first = createDraftFiles({ "a.js": "first" });
    const second = createDraftFiles({ "b.js": "second" });
    const workspace = createWorkspaceFiles({ files: first.files, editorFiles: first.files });

    const treeSnapshots: number[] = [];
    const changes: (readonly string[])[] = [];
    workspace.files.tree.subscribe(() =>
      treeSnapshots.push(workspace.files.tree.getSnapshot().length),
    );
    workspace.files.changes.subscribe((paths) => changes.push(paths));

    await workspace.editorFiles.write("a.js", "edited-first");
    const observed1 = await first.files.read("a.js");

    workspace.switchTo({ files: second.files, editorFiles: second.files });

    const observed2 = workspace.files.tree.getSnapshot();
    const observed3 = await workspace.files.read("b.js");

    await workspace.editorFiles.write("b.js", "edited-second");
    const observed4 = await second.files.read("b.js");
    await first.files.write("a.js", "ignored");
    expect([
      observed1,
      observed2,
      observed3,
      observed4,
      changes,
      treeSnapshots.length >= 1,
    ]).toStrictEqual([
      "edited-first",
      [{ path: "b.js", kind: "file" }],
      "second",
      "edited-second",
      [["a.js"], ["b.js"]],
      true,
    ]);
  });

  it("同じファイルへの書き込みは前の書き込みが終わってから次を実行し、失敗しても次を止めない", async () => {
    const order: string[] = [];
    let finishFirst: () => void = () => undefined;
    let failSecond: (error: Error) => void = () => undefined;
    let count = 0;

    const targetFiles = fakeRuntimeFiles({
      write: vi.fn((path: string, contents: string) => {
        count += 1;
        const n = count;
        order.push(`start:${n}:${path}:${contents}`);
        if (n === 1) {
          return new Promise<void>((resolve) => {
            finishFirst = () => {
              order.push(`end:${n}`);
              resolve();
            };
          });
        }
        if (n === 2) {
          return new Promise<void>((_, reject) => {
            failSecond = (error) => {
              order.push(`fail:${n}`);
              reject(error);
            };
          });
        }
        order.push(`end:${n}`);
        return Promise.resolve();
      }),
    });

    const workspace = createWorkspaceFiles({ files: targetFiles, editorFiles: targetFiles });
    const p1 = workspace.editorFiles.write("index.js", "v1");
    const p2 = workspace.editorFiles.write("index.js", "v2");
    const p3 = workspace.editorFiles.write("index.js", "v3");

    const observed1 = [...order];
    finishFirst();
    await p1;
    await Promise.resolve();
    await Promise.resolve();
    const observed2 = [...order];

    failSecond(new Error("boom"));
    const observed3 = await p2.then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );
    await p3;
    expect([observed1, observed2, observed3, order]).toStrictEqual([
      ["start:1:index.js:v1"],
      ["start:1:index.js:v1", "end:1", "start:2:index.js:v2"],
      expect.stringContaining("boom"),
      [
        "start:1:index.js:v1",
        "end:1",
        "start:2:index.js:v2",
        "fail:2",
        "start:3:index.js:v3",
        "end:3",
      ],
    ]);
  });

  it("recordEdits で記録した操作を返し、停止後は記録しない", async () => {
    const draft = createDraftFiles({ "a.js": "1" });
    const workspace = createWorkspaceFiles({ files: draft.files, editorFiles: draft.files });

    const recorder = workspace.recordEdits();
    await workspace.editorFiles.write("a.js", "2");
    await workspace.files.createDirectory("dir");
    await workspace.files.rename("a.js", "b.js");
    await workspace.files.remove("dir");
    const edits = recorder.stop();

    await workspace.editorFiles.write("b.js", "after");

    expect(edits).toStrictEqual([
      { edit: { kind: "write", path: "a.js", contents: "2" }, timing: "during-read" },
      { edit: { kind: "create-directory", path: "dir" }, timing: "during-read" },
      { edit: { kind: "rename", from: "a.js", to: "b.js" }, timing: "during-read" },
      { edit: { kind: "remove", path: "dir" }, timing: "during-read" },
    ]);
  });

  it("discardPendingWrites で実行中と待ちの書き込みを解決し、後から決着しても新しい書き込み先へ流さない", async () => {
    let finishOldWrite: () => void = () => undefined;
    const oldTarget = fakeRuntimeFiles({
      write: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finishOldWrite = resolve;
          }),
      ),
    });
    const newTarget = fakeRuntimeFiles({
      write: vi.fn(async () => undefined),
    });

    const workspace = createWorkspaceFiles({ files: oldTarget, editorFiles: oldTarget });
    const p1 = workspace.editorFiles.write("index.js", "v1");
    const p2 = workspace.editorFiles.write("index.js", "v2");

    workspace.discardPendingWrites();
    workspace.switchTo({ files: newTarget, editorFiles: newTarget });

    const observed1 = await p1;
    const observed2 = await p2;

    await workspace.editorFiles.write("index.js", "v3");
    finishOldWrite();
    await Promise.resolve();
    await Promise.resolve();
    expect([
      observed1,
      observed2,
      vi.mocked(newTarget.write).mock.calls.length,
      vi.mocked(newTarget.write).mock.calls,
    ]).toStrictEqual([undefined, undefined, 1, expect.arrayContaining([["index.js", "v3"]])]);
  });

  it("switchTo は進行中の書き込み列を捨てず、同じパスの次の書き込みを新しい書き込み先へ流す", async () => {
    let finishFirst: () => void = () => undefined;
    const firstTarget = fakeRuntimeFiles({
      write: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finishFirst = resolve;
          }),
      ),
    });
    const secondTarget = fakeRuntimeFiles({
      write: vi.fn(async () => undefined),
    });

    const workspace = createWorkspaceFiles({ files: firstTarget, editorFiles: firstTarget });
    const p1 = workspace.editorFiles.write("index.js", "v1");
    const p2 = workspace.editorFiles.write("index.js", "v2");

    workspace.switchTo({ files: secondTarget, editorFiles: secondTarget });
    finishFirst();
    await Promise.all([p1, p2]);
    expect([
      vi.mocked(firstTarget.write).mock.calls,
      vi.mocked(secondTarget.write).mock.calls,
    ]).toStrictEqual([
      expect.arrayContaining([["index.js", "v1"]]),
      expect.arrayContaining([["index.js", "v2"]]),
    ]);
  });

  it("recordEdits は開始前から未完了の操作とその後に完了した操作を呼んだ順で返し、捨てた世代は残さない", async () => {
    const oldTarget = fakeRuntimeFiles({
      write: vi.fn(() => new Promise<void>(() => undefined)),
      remove: vi.fn(async () => undefined),
    });
    const newTarget = fakeRuntimeFiles({
      write: vi.fn(async () => undefined),
    });

    const workspace = createWorkspaceFiles({ files: oldTarget, editorFiles: oldTarget });
    const stuck = workspace.editorFiles.write("index.js", "stuck");
    await workspace.files.remove("index.js");

    const recorder1 = workspace.recordEdits();
    const edits1 = recorder1.stop();
    const observed1 = [...edits1];

    workspace.discardPendingWrites();
    await stuck;
    workspace.switchTo({ files: newTarget, editorFiles: newTarget });

    const recorder2 = workspace.recordEdits();
    await workspace.editorFiles.write("index.js", "fresh");
    expect([observed1, recorder2.stop()]).toStrictEqual([
      [
        { edit: { kind: "write", path: "index.js", contents: "stuck" }, timing: "pending" },
        { edit: { kind: "remove", path: "index.js" }, timing: "before-read" },
      ],
      [{ edit: { kind: "write", path: "index.js", contents: "fresh" }, timing: "during-read" }],
    ]);
  });

  it("失敗した操作は recordEdits の一覧から外す", async () => {
    const target = fakeRuntimeFiles({
      write: vi.fn(async () => undefined),
      rename: vi.fn(async () => {
        throw new Error("EEXIST");
      }),
    });
    const workspace = createWorkspaceFiles({ files: target, editorFiles: target });
    const recorder = workspace.recordEdits();

    await workspace.editorFiles.write("a.js", "1");
    expect([
      await workspace.files.rename("a.js", "b.js").then(
        () => "resolved",
        (error: unknown) => (error instanceof Error ? error.message : error),
      ),
      recorder.hasStructuralEdits(),
      recorder.stop(),
    ]).toStrictEqual([
      expect.stringContaining("EEXIST"),
      false,
      [{ edit: { kind: "write", path: "a.js", contents: "1" }, timing: "during-read" }],
    ]);
  });

  it("discardPendingWrites は未完了の構造変更 Promise も解決し、後から失敗しても未処理の拒否にしない", async () => {
    let rejectMkdir: (error: Error) => void = () => undefined;
    let rejectRename: (error: Error) => void = () => undefined;
    let rejectRemove: (error: Error) => void = () => undefined;
    const target = fakeRuntimeFiles({
      createDirectory: vi.fn(
        () =>
          new Promise<void>((_, reject) => {
            rejectMkdir = reject;
          }),
      ),
      rename: vi.fn(
        () =>
          new Promise<void>((_, reject) => {
            rejectRename = reject;
          }),
      ),
      remove: vi.fn(
        () =>
          new Promise<void>((_, reject) => {
            rejectRemove = reject;
          }),
      ),
    });
    const workspace = createWorkspaceFiles({ files: target, editorFiles: target });
    const pMkdir = workspace.files.createDirectory("dir");
    const pRename = workspace.files.rename("a.js", "b.js");
    const pRemove = workspace.files.remove("c.js");

    const observed1 = fileResetCount(workspace.files);
    workspace.discardPendingWrites({ reset: true });
    expect([
      observed1,
      fileResetCount(workspace.files),
      await pMkdir,
      await pRename,
      await pRemove,
    ]).toStrictEqual([0, 1, undefined, undefined, undefined]);

    rejectMkdir(new Error("late mkdir"));
    rejectRename(new Error("late rename"));
    rejectRemove(new Error("late remove"));
    await Promise.resolve();
    await Promise.resolve();
  });

  it("read の間に世代が変わったら、古い結果を捨てて現在の書き込み先から読み直す", async () => {
    let resolveOldRead: (text: string) => void = () => undefined;
    const oldTarget = fakeRuntimeFiles({
      read: vi.fn(
        () =>
          new Promise<string>((resolve) => {
            resolveOldRead = resolve;
          }),
      ),
    });
    const newTarget = fakeRuntimeFiles({
      read: vi.fn(async () => "from-new-generation"),
    });
    const workspace = createWorkspaceFiles({ files: oldTarget, editorFiles: oldTarget });

    const reading = workspace.editorFiles.read("index.js");
    workspace.discardPendingWrites();
    workspace.switchTo({ files: newTarget, editorFiles: newTarget });
    resolveOldRead("stale-old-generation");
    expect([await reading, vi.mocked(newTarget.read).mock.calls]).toStrictEqual([
      "from-new-generation",
      expect.arrayContaining([["index.js"]]),
    ]);
  });

  it("exists が終わらないまま世代が変わったら、現在の書き込み先で確認し直して決着する", async () => {
    vi.useFakeTimers();
    try {
      const oldTarget = fakeRuntimeFiles({
        exists: vi.fn(() => new Promise<boolean>(() => undefined)),
      });
      const newTarget = fakeRuntimeFiles({
        exists: vi.fn(async () => true),
      });
      const workspace = createWorkspaceFiles({ files: oldTarget, editorFiles: oldTarget });

      let settled: boolean | undefined;
      const checking = workspace.files.exists("index.js").then((value) => {
        settled = value;
        return value;
      });
      workspace.discardPendingWrites();
      workspace.switchTo({ files: newTarget, editorFiles: newTarget });

      await vi.advanceTimersByTimeAsync(0);
      expect([settled, await checking, vi.mocked(newTarget.exists).mock.calls]).toStrictEqual([
        true,
        true,
        expect.arrayContaining([["index.js"]]),
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("未完了の構造操作とパスが重なる構造操作は断り、実行環境を呼ばず recordEdits にも入れない", async () => {
    const target = fakeRuntimeFiles({
      createDirectory: vi.fn(() => new Promise<void>(() => undefined)),
      rename: vi.fn(() => new Promise<void>(() => undefined)),
      remove: vi.fn(() => new Promise<void>(() => undefined)),
    });
    const workspace = createWorkspaceFiles({ files: target, editorFiles: target });
    const recorder = workspace.recordEdits();

    void workspace.files.rename("src/a.js", "lib/a.js");

    const refusedRemove = await workspace.files.remove("src/a.js").catch((error: unknown) => error);
    expect([
      isStructuralEditRefusedError(refusedRemove),
      refusedRemove instanceof Error ? refusedRemove.message : "",
      await workspace.files.remove("src").then(
        () => "resolved",
        (error: unknown) => (error instanceof Error ? error.message : error),
      ),
      await workspace.files.createDirectory("src/a.js/sub").then(
        () => "resolved",
        (error: unknown) => (error instanceof Error ? error.message : error),
      ),
      await workspace.files.remove("lib/a.js").then(
        () => "resolved",
        (error: unknown) => (error instanceof Error ? error.message : error),
      ),
      await workspace.files.remove("lib").then(
        () => "resolved",
        (error: unknown) => (error instanceof Error ? error.message : error),
      ),
      await workspace.files.rename("other.js", "lib/a.js/child").then(
        () => "resolved",
        (error: unknown) => (error instanceof Error ? error.message : error),
      ),
      await workspace.files.rename("lib/a.js", "moved.js").then(
        () => "resolved",
        (error: unknown) => (error instanceof Error ? error.message : error),
      ),
      vi.mocked(target.rename).mock.calls.length,
      vi.mocked(target.remove).mock.calls,
      vi.mocked(target.createDirectory).mock.calls,
      recorder.stop(),
    ]).toStrictEqual([
      true,
      PREVIOUS_EDIT_PENDING_MESSAGE,
      expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE),
      expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE),
      expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE),
      expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE),
      expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE),
      expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE),
      1,
      [],
      [],
      [{ edit: { kind: "rename", from: "src/a.js", to: "lib/a.js" }, timing: "pending" }],
    ]);
  });

  it("前の構造操作が成功した後と失敗した後は、重なる構造操作を断らない", async () => {
    let finishFirst: () => void = () => undefined;
    let failSecond: (error: Error) => void = () => undefined;
    const target = fakeRuntimeFiles({
      rename: vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<void>((resolve) => {
              finishFirst = resolve;
            }),
        )
        .mockImplementationOnce(
          () =>
            new Promise<void>((_, reject) => {
              failSecond = reject;
            }),
        ),
      remove: vi.fn(async () => undefined),
    });
    const workspace = createWorkspaceFiles({ files: target, editorFiles: target });

    const first = workspace.files.rename("a.js", "b.js");
    finishFirst();
    await first;

    const second = workspace.files.rename("b.js", "c.js");
    failSecond(new Error("EEXIST"));
    expect([
      await second.then(
        () => "resolved",
        (error: unknown) => (error instanceof Error ? error.message : error),
      ),
      await workspace.files.remove("b.js"),
      vi.mocked(target.remove).mock.calls,
    ]).toStrictEqual([
      expect.stringContaining("EEXIST"),
      undefined,
      expect.arrayContaining([["b.js"]]),
    ]);
  });

  it("重ならない構造操作と重なる書き込みは断らず、未完了の書き込みと重なる構造操作も断らない", async () => {
    const target = fakeRuntimeFiles({
      write: vi.fn(() => new Promise<void>(() => undefined)),
      createDirectory: vi.fn(async () => undefined),
      rename: vi.fn(() => new Promise<void>(() => undefined)),
      remove: vi.fn(async () => undefined),
    });
    const workspace = createWorkspaceFiles({ files: target, editorFiles: target });

    void workspace.editorFiles.write("a.js", "v1");
    void workspace.files.rename("a.js", "lib/a.js");

    const observed1 = await workspace.files.createDirectory("other");
    const observed2 = await workspace.files.remove("unrelated.js");
    void workspace.editorFiles.write("lib/a.js", "v2");
    expect([
      observed1,
      observed2,
      vi.mocked(target.createDirectory).mock.calls,
      vi.mocked(target.remove).mock.calls,
      vi.mocked(target.rename).mock.calls,
      vi.mocked(target.write).mock.calls,
      vi.mocked(target.write).mock.calls,
    ]).toStrictEqual([
      undefined,
      undefined,
      expect.arrayContaining([["other"]]),
      expect.arrayContaining([["unrelated.js"]]),
      expect.arrayContaining([["a.js", "lib/a.js"]]),
      expect.arrayContaining([["a.js", "v1"]]),
      expect.arrayContaining([["lib/a.js", "v2"]]),
    ]);
  });

  it("refuseStructuralEdits の間は構造操作だけを断り、返された関数を呼ぶと受け付ける", async () => {
    const target = fakeRuntimeFiles({
      write: vi.fn(async () => undefined),
      createDirectory: vi.fn(async () => undefined),
      rename: vi.fn(async () => undefined),
      remove: vi.fn(async () => undefined),
    });
    const workspace = createWorkspaceFiles({ files: target, editorFiles: target });

    const stopRefusing = workspace.refuseStructuralEdits();

    const refusedMkdir = await workspace.files
      .createDirectory("dir")
      .catch((error: unknown) => error);
    const observed1 = isStructuralEditRefusedError(refusedMkdir);
    const observed2 = refusedMkdir instanceof Error ? refusedMkdir.message : "";
    const observed3 = await workspace.files.rename("a.js", "b.js").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );
    const observed4 = await workspace.files.remove("a.js").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );
    const observed5 = await workspace.editorFiles.write("a.js", "ok");

    const observed6 = vi.mocked(target.createDirectory).mock.calls.slice();
    const observed7 = vi.mocked(target.rename).mock.calls.slice();
    const observed8 = vi.mocked(target.remove).mock.calls.slice();
    const observed9 = vi.mocked(target.write).mock.calls.slice();

    stopRefusing();
    expect([
      observed1,
      observed2,
      observed3,
      observed4,
      observed5,
      observed6,
      observed7,
      observed8,
      observed9,
      await workspace.files.createDirectory("dir"),
      await workspace.files.rename("a.js", "b.js"),
      await workspace.files.remove("b.js"),
    ]).toStrictEqual([
      true,
      RESTART_READING_MESSAGE,
      expect.stringContaining(RESTART_READING_MESSAGE),
      expect.stringContaining(RESTART_READING_MESSAGE),
      undefined,
      [],
      [],
      [],
      expect.arrayContaining([["a.js", "ok"]]),
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("世代を破棄した後は未完了の操作や前の世代の refuseStructuralEdits の影響を受けない", async () => {
    const oldTarget = fakeRuntimeFiles({
      rename: vi.fn(() => new Promise<void>(() => undefined)),
    });
    const newTarget = fakeRuntimeFiles({
      remove: vi.fn(async () => undefined),
      createDirectory: vi.fn(async () => undefined),
    });
    const workspace = createWorkspaceFiles({ files: oldTarget, editorFiles: oldTarget });

    const stuck = workspace.files.rename("a.js", "b.js");
    const stopOld = workspace.refuseStructuralEdits();

    workspace.discardPendingWrites();
    await stuck;
    workspace.switchTo({ files: newTarget, editorFiles: newTarget });

    const observed1 = await workspace.files.remove("a.js");

    const stopNew = workspace.refuseStructuralEdits();
    stopOld();
    const observed2 = await workspace.files.createDirectory("dir").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );
    stopNew();
    expect([observed1, observed2, await workspace.files.createDirectory("dir")]).toStrictEqual([
      undefined,
      expect.stringContaining(RESTART_READING_MESSAGE),
      undefined,
    ]);
  });

  it("前の名前変更かディレクトリ作成が終わる前に、行き先と同じ名前で新しいファイルを作るときは断り、終わった後・別の名前・エディタの入力は断らない", async () => {
    let finishRename: () => void = () => undefined;
    let finishMkdir: () => void = () => undefined;
    const target = fakeRuntimeFiles({
      write: vi.fn(async () => undefined),
      rename: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finishRename = resolve;
          }),
      ),
      createDirectory: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finishMkdir = resolve;
          }),
      ),
    });
    const workspace = createWorkspaceFiles({ files: target, editorFiles: target });
    const recorder = workspace.recordEdits();

    const renaming = workspace.files.rename("a.js", "t.js");
    const refusedAfterRename = await workspace.files
      .write("t.js", "")
      .catch((error: unknown) => error);
    const observed1 = isStructuralEditRefusedError(refusedAfterRename);
    const observed2 = refusedAfterRename instanceof Error ? refusedAfterRename.message : "";
    const observed3 = await workspace.files.write("other.js", "");
    const observed4 = await workspace.editorFiles.write("t.js", "editor-input");

    const observed5 = vi.mocked(target.write).mock.calls.slice();
    const observed6 = vi.mocked(target.write).mock.calls.slice();
    const observed7 = vi.mocked(target.write).mock.calls.slice();

    finishRename();
    await renaming;
    const observed8 = await workspace.files.write("t.js", "");

    const creating = workspace.files.createDirectory("dir");
    const refusedAfterMkdir = await workspace.files
      .write("dir", "")
      .catch((error: unknown) => error);
    const observed9 = isStructuralEditRefusedError(refusedAfterMkdir);
    const observed10 = refusedAfterMkdir instanceof Error ? refusedAfterMkdir.message : "";
    const observed11 = await workspace.files.write("other2.js", "");
    const observed12 = await workspace.editorFiles.write("dir", "editor-input");

    const observed13 = vi.mocked(target.write).mock.calls.slice();

    finishMkdir();
    await creating;
    const observed14 = await workspace.files.write("dir", "");

    const edits = recorder.stop();
    expect([
      observed1,
      observed2,
      observed3,
      observed4,
      observed5,
      observed6,
      observed7,
      observed8,
      observed9,
      observed10,
      observed11,
      observed12,
      observed13,
      observed14,
      edits.filter(
        ({ edit }) => edit.kind === "write" && edit.path === "t.js" && edit.contents === "",
      ).length,
      edits.filter(
        ({ edit }) => edit.kind === "write" && edit.path === "dir" && edit.contents === "",
      ).length,
    ]).toStrictEqual([
      true,
      PREVIOUS_EDIT_PENDING_MESSAGE,
      undefined,
      undefined,
      expect.not.arrayContaining([["t.js", ""]]),
      expect.arrayContaining([["other.js", ""]]),
      expect.arrayContaining([["t.js", "editor-input"]]),
      undefined,
      true,
      PREVIOUS_EDIT_PENDING_MESSAGE,
      undefined,
      undefined,
      expect.not.arrayContaining([["dir", ""]]),
      undefined,
      1,
      1,
    ]);
  });

  it("新しいファイルの保存が終わる前に同じ名前でディレクトリを作るときは断り、終わった後・別の名前では断らず、入力が終わらない名前でも断る", async () => {
    let finishCreate: () => void = () => undefined;
    const target = fakeRuntimeFiles({
      write: vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<void>((resolve) => {
              finishCreate = resolve;
            }),
        )
        .mockImplementationOnce(() => new Promise<void>(() => undefined)),
      createDirectory: vi.fn(async () => undefined),
    });
    const workspace = createWorkspaceFiles({ files: target, editorFiles: target });
    const recorder = workspace.recordEdits();

    const creatingFile = workspace.files.write("t", "");
    const refusedMkdir = await workspace.files
      .createDirectory("t")
      .catch((error: unknown) => error);
    const observed1 = isStructuralEditRefusedError(refusedMkdir);
    const observed2 = refusedMkdir instanceof Error ? refusedMkdir.message : "";
    const observed3 = await workspace.files.createDirectory("other");

    const observed4 = vi.mocked(target.createDirectory).mock.calls.slice();
    const observed5 = vi.mocked(target.createDirectory).mock.calls.slice();

    finishCreate();
    await creatingFile;
    const observed6 = await workspace.files.createDirectory("t");

    void workspace.editorFiles.write("existing", "edited");
    const observed7 = await workspace.files.createDirectory("existing").then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );

    const edits = recorder.stop();
    expect([
      observed1,
      observed2,
      observed3,
      observed4,
      observed5,
      observed6,
      observed7,
      edits.filter(({ edit }) => edit.kind === "create-directory" && edit.path === "t").length,
    ]).toStrictEqual([
      true,
      PREVIOUS_EDIT_PENDING_MESSAGE,
      undefined,
      expect.not.arrayContaining([["t"]]),
      expect.arrayContaining([["other"]]),
      undefined,
      expect.stringContaining(PREVIOUS_EDIT_PENDING_MESSAGE),
      1,
    ]);
  });

  const pendingTarget = () =>
    fakeRuntimeFiles({
      write: vi.fn(() => new Promise<void>(() => undefined)),
      createDirectory: vi.fn(() => new Promise<void>(() => undefined)),
      rename: vi.fn(() => new Promise<void>(() => undefined)),
      remove: vi.fn(() => new Promise<void>(() => undefined)),
    });

  type Files = ReturnType<typeof createWorkspaceFiles>;
  type Act = readonly [label: string, run: (workspace: Files) => Promise<void>];

  const create = (path: string): Act => [`${path} を新しく作る`, (w) => w.files.write(path, "")];
  const mkdir = (path: string): Act => [
    `ディレクトリ ${path} を作る`,
    (w) => w.files.createDirectory(path),
  ];
  const move = (from: string, to: string): Act => [
    `${from}→${to}`,
    (w) => w.files.rename(from, to),
  ];
  const del = (path: string): Act => [`${path} を削除`, (w) => w.files.remove(path)];
  const input = (path: string): Act => [
    `${path} へ入力`,
    (w) => w.editorFiles.write(path, "typed"),
  ];

  const REFUSED: readonly (readonly [Act, Act])[] = [
    [move("a", "t"), create("a")],
    [move("d", "e"), create("d")],
    [del("d"), create("d")],
    [move("a.js", "b.js"), create("a.js")],
    [del("a.js"), create("a.js")],
    [del("lib"), create("lib")],
    [del("lib"), create("lib/a.js")],
    [create("t"), move("a", "t")],
    [create("t"), create("t")],
    [input("a"), create("a")],
    [input("a"), move("b", "a")],
    [input("d/x"), mkdir("d")],
  ];

  const ACCEPTED: readonly (readonly [Act, Act])[] = [
    [mkdir("lib"), create("lib/a")],
    [create("t"), input("t")],
    [create("t"), move("t", "u")],
    [create("t"), del("t")],
    [create("t"), create("u")],
    [input("a"), move("a", "b")],
    [move("a.js", "b.js"), create("a.js.bak")],
    [move("lib", "lib2"), create("lib/a.js")],
    [move("a", "t"), create("other")],
    [move("a", "t"), input("t")],
  ];

  const pairsOf = (rows: readonly (readonly [Act, Act])[]) =>
    rows.map(([first, next]) => [first[0], next[0], first[1], next[1]] as const);

  it.each(pairsOf(REFUSED))(
    "未完了の「%s」の後の「%s」は断る",
    async (_first, _next, first, next) => {
      const workspace = createWorkspaceFiles({
        files: pendingTarget(),
        editorFiles: pendingTarget(),
      });
      void first(workspace);
      const error = await next(workspace).catch((caught: unknown) => caught);
      expect([
        isStructuralEditRefusedError(error),
        error instanceof Error ? error.message : "",
      ]).toStrictEqual([true, PREVIOUS_EDIT_PENDING_MESSAGE]);
    },
  );

  it.each(pairsOf(ACCEPTED))(
    "未完了の「%s」の後の「%s」は断らない",
    async (_first, _next, first, next) => {
      const workspace = createWorkspaceFiles({
        files: pendingTarget(),
        editorFiles: pendingTarget(),
      });
      void first(workspace);
      const refused = vi.fn();
      void next(workspace).catch(refused);
      await Promise.resolve();
      await Promise.resolve();
      expect(refused).not.toHaveBeenCalled();
    },
  );

  const PREVIOUS_OF_A: readonly Act[] = [move("a", "t"), del("a"), input("a")];
  const settling = (fails: boolean) => {
    const settle = () => (fails ? Promise.reject(new Error("EIO")) : Promise.resolve());
    let first = true;
    const once = () => {
      if (!first) return Promise.resolve();
      first = false;
      return settle();
    };
    return fakeRuntimeFiles({
      write: vi.fn(once),
      rename: vi.fn(once),
      remove: vi.fn(once),
    });
  };

  it.each(PREVIOUS_OF_A)(
    "読み込みを始めた後に成功した「%s」の後は、読み込みが終わるまで a の作成を断る",
    async (_label, first) => {
      const target = settling(false);
      const workspace = createWorkspaceFiles({ files: target, editorFiles: target });
      const running = first(workspace);
      const stop = workspace.refuseStructuralEdits();
      await running;
      const observed1 = await workspace.files.write("a", "").then(
        () => "resolved",
        (error: unknown) => (error instanceof Error ? error.message : error),
      );
      stop();
      expect([observed1, await workspace.files.write("a", "")]).toStrictEqual([
        expect.stringContaining(RESTART_READING_MESSAGE),
        undefined,
      ]);
    },
  );

  it.each(PREVIOUS_OF_A)(
    "読み込みを始めた後に失敗した「%s」の後は、読み込みの間も a の作成を断らない",
    async (_label, first) => {
      const target = settling(true);
      const workspace = createWorkspaceFiles({ files: target, editorFiles: target });
      const running = first(workspace);
      workspace.refuseStructuralEdits();
      expect([
        await running.then(
          () => "resolved",
          (error: unknown) => (error instanceof Error ? error.message : error),
        ),
        await workspace.files.write("a", ""),
      ]).toStrictEqual([expect.stringContaining("EIO"), undefined]);
    },
  );

  it.each(PREVIOUS_OF_A)(
    "前の「%s」が読み込みを始める前に成功するか失敗した後は、a の作成を断らない",
    async (_label, first) => {
      for (const fails of [false, true]) {
        const target = settling(fails);
        const workspace = createWorkspaceFiles({ files: target, editorFiles: target });
        workspace.recordEdits();
        await first(workspace).catch(() => undefined);
        workspace.refuseStructuralEdits();
        await expect(workspace.files.write("a", "")).resolves.toBeUndefined();
      }
    },
  );

  it("世代を捨てた後は、前の世代の未完了の操作で名前の使い直しを断らない", async () => {
    const workspace = createWorkspaceFiles({
      files: pendingTarget(),
      editorFiles: pendingTarget(),
    });
    void workspace.files.rename("a", "t");
    workspace.discardPendingWrites();
    const next = fakeRuntimeFiles({ write: vi.fn(async () => undefined) });
    workspace.switchTo({ files: next, editorFiles: next });
    await expect(workspace.files.write("a", "")).resolves.toBeUndefined();
  });
});
