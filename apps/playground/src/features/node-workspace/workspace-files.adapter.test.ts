import { describe, expect, it, vi } from "vitest";

import { createDraftFiles } from "./draft-files.adapter";
import { fakeRuntimeFiles } from "./fake-session.adapter";
import { createWorkspaceFiles, fileResetCount } from "./workspace-files.adapter";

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
    expect(await first.files.read("a.js")).toBe("edited-first");

    workspace.switchTo({ files: second.files, editorFiles: second.files });

    expect(workspace.files.tree.getSnapshot()).toStrictEqual([{ path: "b.js", kind: "file" }]);
    expect(await workspace.files.read("b.js")).toBe("second");

    await workspace.editorFiles.write("b.js", "edited-second");
    expect(await second.files.read("b.js")).toBe("edited-second");
    await first.files.write("a.js", "ignored");
    expect(changes).toStrictEqual([["a.js"], ["b.js"]]);
    expect(treeSnapshots.length).toBeGreaterThanOrEqual(1);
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

    expect(order).toStrictEqual(["start:1:index.js:v1"]);
    finishFirst();
    await p1;
    await Promise.resolve();
    await Promise.resolve();
    expect(order).toStrictEqual(["start:1:index.js:v1", "end:1", "start:2:index.js:v2"]);

    failSecond(new Error("boom"));
    await expect(p2).rejects.toThrow("boom");
    await p3;
    expect(order).toStrictEqual([
      "start:1:index.js:v1",
      "end:1",
      "start:2:index.js:v2",
      "fail:2",
      "start:3:index.js:v3",
      "end:3",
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

    await expect(p1).resolves.toBeUndefined();
    await expect(p2).resolves.toBeUndefined();

    await workspace.editorFiles.write("index.js", "v3");
    finishOldWrite();
    await Promise.resolve();
    await Promise.resolve();

    expect(newTarget.write).toHaveBeenCalledTimes(1);
    expect(newTarget.write).toHaveBeenCalledWith("index.js", "v3");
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

    expect(firstTarget.write).toHaveBeenCalledWith("index.js", "v1");
    expect(secondTarget.write).toHaveBeenCalledWith("index.js", "v2");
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
    expect(edits1).toStrictEqual([
      { edit: { kind: "write", path: "index.js", contents: "stuck" }, timing: "pending" },
      { edit: { kind: "remove", path: "index.js" }, timing: "before-read" },
    ]);

    workspace.discardPendingWrites();
    await stuck;
    workspace.switchTo({ files: newTarget, editorFiles: newTarget });

    const recorder2 = workspace.recordEdits();
    await workspace.editorFiles.write("index.js", "fresh");
    expect(recorder2.stop()).toStrictEqual([
      { edit: { kind: "write", path: "index.js", contents: "fresh" }, timing: "during-read" },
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
    await expect(workspace.files.rename("a.js", "b.js")).rejects.toThrow("EEXIST");

    expect(recorder.hasStructuralEdits()).toBe(false);
    expect(recorder.stop()).toStrictEqual([
      { edit: { kind: "write", path: "a.js", contents: "1" }, timing: "during-read" },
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

    expect(fileResetCount(workspace.files)).toBe(0);
    workspace.discardPendingWrites({ reset: true });
    expect(fileResetCount(workspace.files)).toBe(1);

    await expect(pMkdir).resolves.toBeUndefined();
    await expect(pRename).resolves.toBeUndefined();
    await expect(pRemove).resolves.toBeUndefined();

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

    await expect(reading).resolves.toBe("from-new-generation");
    expect(newTarget.read).toHaveBeenCalledWith("index.js");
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
      expect(settled).toBe(true);
      await expect(checking).resolves.toBe(true);
      expect(newTarget.exists).toHaveBeenCalledWith("index.js");
    } finally {
      vi.useRealTimers();
    }
  });
});
