import { describe, expect, it, vi } from "vitest";

import { createDraftFiles } from "./draft-files.adapter";
import { fakeRuntimeFiles } from "./fake-session.adapter";
import { createWorkspaceFiles } from "./workspace-files.adapter";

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
    // 前の書き込み先の変更はもう転送しない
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

    const stop = workspace.recordEdits();
    await workspace.editorFiles.write("a.js", "2");
    await workspace.files.createDirectory("dir");
    await workspace.files.rename("a.js", "b.js");
    await workspace.files.remove("dir");
    const edits = stop();

    await workspace.editorFiles.write("b.js", "after");

    expect(edits).toStrictEqual([
      { kind: "write", path: "a.js", contents: "2" },
      { kind: "create-directory", path: "dir" },
      { kind: "rename", from: "a.js", to: "b.js" },
      { kind: "remove", path: "dir" },
    ]);
  });
});
