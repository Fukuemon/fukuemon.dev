import { afterEach, describe, expect, it, vi } from "vitest";

import { createDraftFiles } from "./draft-files.adapter";
import { flushDraftToRuntime } from "./flush-draft.adapter";

afterEach(() => {
  vi.useRealTimers();
});

describe("flushDraftToRuntime", () => {
  it("差を remove、createDirectory、write の順に 1 つずつ書き、空になったら onSynced を呼ぶ", async () => {
    const draft = createDraftFiles({ "a.js": "1", "old.js": "x" });
    const booted = draft.snapshot();
    await draft.files.remove("old.js");
    await draft.files.createDirectory("empty");
    await draft.files.write("a.js", "2");
    await draft.files.write("dir/new.js", "3");

    const calls: string[] = [];
    const onSynced = vi.fn(() => calls.push("synced"));
    await flushDraftToRuntime(
      {
        remove: async (path) => {
          calls.push(`remove:${path}`);
        },
        createDirectory: async (path) => {
          calls.push(`mkdir:${path}`);
        },
        write: async (path, contents) => {
          calls.push(`write:${path}=${contents}`);
        },
      },
      booted,
      draft.snapshot,
      onSynced,
    );
    expect([calls, vi.mocked(onSynced).mock.calls.length]).toStrictEqual([
      ["remove:old.js", "mkdir:dir", "mkdir:empty", "write:a.js=2", "write:dir/new.js=3", "synced"],
      1,
    ]);
  });

  it("差を書いている間の入力も次の繰り返しで反映してから onSynced を呼ぶ", async () => {
    const draft = createDraftFiles({ "index.js": "initial" });
    const booted = draft.snapshot();
    await draft.files.write("index.js", "first");

    const written: string[] = [];
    let syncedAt = -1;
    await flushDraftToRuntime(
      {
        remove: async () => undefined,
        createDirectory: async () => undefined,
        write: async (_path, contents) => {
          written.push(contents);
          if (contents === "first") {
            await draft.files.write("index.js", "second");
          }
        },
      },
      booted,
      draft.snapshot,
      () => {
        syncedAt = written.length;
      },
    );
    expect([written, syncedAt]).toStrictEqual([["first", "second"], 2]);
  });

  it("1 回の書き込みが上限を超えたら失敗し、onSynced を呼ばない", async () => {
    vi.useFakeTimers();
    const draft = createDraftFiles({ "index.js": "1" });
    const booted = draft.snapshot();
    await draft.files.write("index.js", "2");

    const onSynced = vi.fn();
    const flushing = flushDraftToRuntime(
      {
        remove: async () => undefined,
        createDirectory: async () => undefined,
        write: () => new Promise<void>(() => undefined),
      },
      booted,
      draft.snapshot,
      onSynced,
      { writeTimeoutMs: 1_000 },
    );
    const failure = flushing.then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.message : error),
    );
    await vi.advanceTimersByTimeAsync(1_000);
    expect([await failure, vi.mocked(onSynced).mock.calls]).toStrictEqual([
      expect.stringContaining("1000 ms で終わらない"),
      [],
    ]);
  });
});
