import { describe, expect, it, vi } from "vitest";

import type { Workspace } from "../../../../infrastructure/persistence/workspace";
import type { NodeRecord } from "../../../../infrastructure/persistence/node-record.logic";
import { createRecordSaver } from "./record-saver.adapter";

const record: NodeRecord = { files: { "index.js": "b" }, version: "v1", savedAt: 1 };

describe("createRecordSaver", () => {
  it("書き直しを待ちに入れたまま消して失敗しても、後で書き直す", async () => {
    const saves: NodeRecord[] = [];
    const storage = {
      load: async () => ({ kind: "empty" }) as const,
      save: vi.fn(async (next: NodeRecord) => {
        saves.push(next);
      }),
      clear: vi.fn(async () => undefined).mockRejectedValueOnce(new Error("消せない")),
    } satisfies Workspace<NodeRecord>;
    const saver = createRecordSaver({
      storage,
      record,
      needsRewrite: true,
      canSave: true,
      projectVersion: "v1",
      now: () => 9,
    });
    const cleared = saver.clear();
    await expect(cleared).rejects.toThrow("消せない");
    saver.rewriteIfUnsaved();
    await vi.waitFor(() => expect(saves.map((saved) => saved.files)).toStrictEqual([record.files]));
  });

  it("書き直しが通っても、訪問者の変更を待つ印を戻さない", async () => {
    const storage = {
      load: async () => ({ kind: "empty" }) as const,
      save: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    } satisfies Workspace<NodeRecord>;
    const saver = createRecordSaver({
      storage,
      record,
      needsRewrite: true,
      canSave: true,
      projectVersion: "v1",
      now: () => 9,
    });
    saver.noteChange();
    await vi.waitFor(() => expect(storage.save).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(saver.savePending.getSnapshot()).toBe(true);
  });

  it("待ちで置き換えられた保存があっても、最後の変更を含む保存が通るまで印を戻さない", async () => {
    const releases: (() => void)[] = [];
    const storage = {
      load: async () => ({ kind: "empty" }) as const,
      save: vi.fn((_next: NodeRecord) => new Promise<void>((resolve) => releases.push(resolve))),
      clear: vi.fn(async () => undefined),
    } satisfies Workspace<NodeRecord>;
    const saver = createRecordSaver({
      storage,
      record: undefined,
      needsRewrite: false,
      canSave: true,
      projectVersion: "v1",
      now: () => 9,
    });
    const read = (text: string) =>
      ({
        kind: "read",
        entries: [{ path: "index.js", kind: "file", size: text.length, text }],
      }) as const;
    saver.noteChange();
    saver.persist(read("a"), saver.changeCount());
    await vi.waitFor(() => expect(releases).toHaveLength(1));
    saver.noteChange();
    saver.persist(read("b"), saver.changeCount());
    saver.noteChange();
    saver.persist(read("c"), saver.changeCount());
    releases[0]?.();
    await vi.waitFor(() => expect(releases).toHaveLength(2));
    const afterFirst = saver.savePending.getSnapshot();
    releases[1]?.();
    await vi.waitFor(() => expect(saver.savePending.getSnapshot()).toBe(false));
    expect({
      afterFirst,
      written: storage.save.mock.calls.map(([next]) => next.files["index.js"]),
    }).toStrictEqual({ afterFirst: true, written: ["a", "c"] });
  });

  it("beginWrite の実行中に先行の保存が通っても戻さず、失敗や後の保存完了で戻す", async () => {
    const storage = {
      load: async () => ({ kind: "empty" }) as const,
      save: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    } satisfies Workspace<NodeRecord>;
    const saver = createRecordSaver({
      storage,
      record: undefined,
      needsRewrite: false,
      canSave: true,
      projectVersion: "v1",
      now: () => 9,
    });
    const read = (text: string) =>
      ({
        kind: "read",
        entries: [{ path: "index.js", kind: "file", size: text.length, text }],
      }) as const;
    saver.noteChange();
    const readAtFirst = saver.changeCount();
    const finishWrite = saver.beginWrite();
    saver.persist(read("a"), readAtFirst);
    await vi.waitFor(() => expect(storage.save).toHaveBeenCalledTimes(1));
    const whileWriting = saver.savePending.getSnapshot();
    finishWrite("failed");
    const afterFailedWrite = saver.savePending.getSnapshot();
    const finishWrite2 = saver.beginWrite();
    finishWrite2("succeeded");
    const afterSucceededWrite = saver.savePending.getSnapshot();
    saver.persist(read("b"), saver.changeCount());
    await vi.waitFor(() => expect(saver.savePending.getSnapshot()).toBe(false));
    expect({ whileWriting, afterFailedWrite, afterSucceededWrite }).toStrictEqual({
      whileWriting: true,
      afterFailedWrite: false,
      afterSucceededWrite: true,
    });
  });

  it("clear の前に始めた beginWrite が後から完了しても savePending を立てない", async () => {
    const storage = {
      load: async () => ({ kind: "empty" }) as const,
      save: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    } satisfies Workspace<NodeRecord>;
    const saver = createRecordSaver({
      storage,
      record: undefined,
      needsRewrite: false,
      canSave: true,
      projectVersion: "v1",
      now: () => 9,
    });
    const finishWrite = saver.beginWrite("index.js");
    await saver.clear();
    finishWrite("succeeded");
    expect(saver.savePending.getSnapshot()).toBe(false);
  });

  it("failedPath 付き書き込みの失敗は別ファイルの保存では外さず、同ファイルの再成功と保存完了で外す", async () => {
    const storage = {
      load: async () => ({ kind: "empty" }) as const,
      save: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    } satisfies Workspace<NodeRecord>;
    const saver = createRecordSaver({
      storage,
      record: undefined,
      needsRewrite: false,
      canSave: true,
      projectVersion: "v1",
      now: () => 9,
    });
    const read = (entries: Record<string, string>) =>
      ({
        kind: "read",
        entries: Object.entries(entries).map(([path, text]) => ({
          path,
          kind: "file" as const,
          size: text.length,
          text,
        })),
      }) as const;

    const failIndex = saver.beginWrite("index.js");
    failIndex("failed");
    const afterFail = saver.savePending.getSnapshot();

    // 別のファイルが成功して保存が終わっても、index.js の未反映失敗が残る
    const writeOther = saver.beginWrite("other.js");
    writeOther("succeeded");
    saver.persist(read({ "other.js": "x" }), saver.changeCount());
    await vi.waitFor(() => expect(storage.save).toHaveBeenCalledTimes(1));
    const afterOtherSaved = saver.savePending.getSnapshot();

    // 同じ index.js の書き込みが成功し、保存が完了すると戻る
    const retryIndex = saver.beginWrite("index.js");
    retryIndex("succeeded");
    const beforeRetrySaved = saver.savePending.getSnapshot();
    saver.persist(read({ "index.js": "ok", "other.js": "x" }), saver.changeCount());
    await vi.waitFor(() => expect(saver.savePending.getSnapshot()).toBe(false));

    expect({ afterFail, afterOtherSaved, beforeRetrySaved }).toStrictEqual({
      afterFail: true,
      afterOtherSaved: true,
      beforeRetrySaved: true,
    });
  });

  it("古い書き込みの遅延失敗で新しい成功を上書きせず、古い成功で新しい失敗を消さない", async () => {
    const storage = {
      load: async () => ({ kind: "empty" }) as const,
      save: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    } satisfies Workspace<NodeRecord>;
    const saver = createRecordSaver({
      storage,
      record: undefined,
      needsRewrite: false,
      canSave: true,
      projectVersion: "v1",
      now: () => 9,
    });
    const read = (text: string) =>
      ({
        kind: "read",
        entries: [{ path: "index.js", kind: "file", size: text.length, text }],
      }) as const;

    const oldWrite = saver.beginWrite("index.js");
    const newWrite = saver.beginWrite("index.js");
    newWrite("succeeded");
    saver.persist(read("new"), saver.changeCount());
    await vi.waitFor(() => expect(storage.save).toHaveBeenCalledTimes(1));
    oldWrite("failed");
    const afterLateOldFail = saver.savePending.getSnapshot();

    // 新しい書き込みが失敗した後に古い書き込みが成功しても失敗を残す
    const olderPending = saver.beginWrite("index.js");
    const newerFailed = saver.beginWrite("index.js");
    newerFailed("failed");
    olderPending("succeeded");
    saver.persist(read("older"), saver.changeCount());
    await vi.waitFor(() => expect(storage.save).toHaveBeenCalledTimes(2));
    const afterLateOldSuccess = saver.savePending.getSnapshot();

    expect({ afterLateOldFail, afterLateOldSuccess }).toStrictEqual({
      afterLateOldFail: false,
      afterLateOldSuccess: true,
    });
  });

  it("cancelled、clearFailedWrite、clearFailedWrites、clear で未反映失敗を外す", async () => {
    const storage = {
      load: async () => ({ kind: "empty" }) as const,
      save: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    } satisfies Workspace<NodeRecord>;
    const saver = createRecordSaver({
      storage,
      record: undefined,
      needsRewrite: false,
      canSave: true,
      projectVersion: "v1",
      now: () => 9,
    });

    const cancelled = saver.beginWrite("index.js");
    cancelled("cancelled");
    const afterCancel = saver.savePending.getSnapshot();

    saver.beginWrite("src/a.js")("failed");
    saver.clearFailedWrite("src");
    const afterClearDir = saver.savePending.getSnapshot();

    saver.beginWrite("index.js")("failed");
    saver.clearFailedWrites();
    const afterClearAll = saver.savePending.getSnapshot();

    saver.beginWrite("index.js")("failed");
    await saver.clear();
    const afterReset = saver.savePending.getSnapshot();

    expect({ afterCancel, afterClearDir, afterClearAll, afterReset }).toStrictEqual({
      afterCancel: false,
      afterClearDir: false,
      afterClearAll: false,
      afterReset: false,
    });
  });

  it("clearFailedWrite の前に始めた書き込みが遅延失敗しても印を復活させず、後の同名ファイルの新規失敗は保持する", () => {
    const storage = {
      load: async () => ({ kind: "empty" }) as const,
      save: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    } satisfies Workspace<NodeRecord>;
    const saver = createRecordSaver({
      storage,
      record: undefined,
      needsRewrite: false,
      canSave: true,
      projectVersion: "v1",
      now: () => 9,
    });

    const staleWrite = saver.beginWrite("dir/t.js");
    saver.clearFailedWrite("dir");
    staleWrite("failed");
    const afterStaleFail = saver.savePending.getSnapshot();

    // 削除や名前変更の後に同名で作り直したファイルの新しい書き込みが失敗した場合は保持する
    const recreatedWrite = saver.beginWrite("dir/t.js");
    recreatedWrite("failed");
    const afterRecreatedFail = saver.savePending.getSnapshot();

    expect({ afterStaleFail, afterRecreatedFail }).toStrictEqual({
      afterStaleFail: false,
      afterRecreatedFail: true,
    });
  });

  it("未保存のパスは、その変更を含む保存が通ると外れる", async () => {
    const storage = {
      load: async () => ({ kind: "empty" }) as const,
      save: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    } satisfies Workspace<NodeRecord>;
    const saver = createRecordSaver({
      storage,
      record: undefined,
      needsRewrite: false,
      canSave: true,
      projectVersion: "v1",
      now: () => 9,
    });
    saver.noteChange(["index.js"]);
    const readAt = saver.changeCount();
    saver.noteChange(["later.js"]);
    saver.persist({ kind: "read", entries: [] }, readAt);
    await saver.settled();
    expect([...saver.unsavedPaths.getSnapshot()]).toStrictEqual(["later.js"]);
  });

  it("保存できないページでは、未保存のパスが残る", async () => {
    const storage = {
      load: async () => ({ kind: "empty" }) as const,
      save: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    } satisfies Workspace<NodeRecord>;
    const saver = createRecordSaver({
      storage,
      record: undefined,
      needsRewrite: false,
      canSave: false,
      projectVersion: "v1",
      now: () => 9,
    });
    saver.noteChange(["index.js"]);
    saver.persist({ kind: "read", entries: [] });
    await saver.settled();
    expect([...saver.unsavedPaths.getSnapshot()]).toStrictEqual(["index.js"]);
  });

  it.each([true, false])(
    "リンクと、テキストで読めないファイルと、1 MB を超えるファイルを、保存されないパスに持つ（canSave が %s）",
    async (canSave) => {
      const storage = {
        load: async () => ({ kind: "empty" }) as const,
        save: vi.fn(async () => undefined),
        clear: vi.fn(async () => undefined),
      } satisfies Workspace<NodeRecord>;
      const saver = createRecordSaver({
        storage,
        record: undefined,
        needsRewrite: false,
        canSave,
        projectVersion: "v1",
        now: () => 9,
      });
      const unsavable = ["link/a.js", "bin/a.png", "big/a.txt"];
      saver.noteChange([...unsavable, "src/a.js"]);
      saver.persist({
        kind: "read",
        entries: [
          { path: "link/a.js", kind: "other", size: 1, text: null },
          { path: "bin/a.png", kind: "file", size: 1, text: null },
          { path: "big/a.txt", kind: "file", size: 2_000_000, text: null },
          { path: "src/a.js", kind: "file", size: 1, text: "1" },
        ],
      });
      saver.persist({ kind: "over-limit" });

      expect([...saver.unsavablePaths.getSnapshot()]).toStrictEqual(unsavable);
      await saver.settled();
      expect(saver.unsavedPaths.getSnapshot().size).toBe(canSave ? 0 : 4);

      await saver.clear();
      expect(saver.unsavablePaths.getSnapshot().size).toBe(0);
    },
  );
});
