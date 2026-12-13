import { describe, expect, it, vi } from "vitest";

import type { Workspace } from "../workspace/workspace";
import { type NodeRecord, createRecordSaver } from "./record-saver";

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
    finishWrite(false);
    const afterFailedWrite = saver.savePending.getSnapshot();
    const finishWrite2 = saver.beginWrite();
    finishWrite2(true);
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
    const finishWrite = saver.beginWrite();
    await saver.clear();
    finishWrite(true);
    expect(saver.savePending.getSnapshot()).toBe(false);
  });
});
