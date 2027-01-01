import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DELETE_BLOCKED, createBrowserDatabase } from "./index";

/** deleteDatabase が、渡したイベントを送る要求を返す偽物の indexedDB。 */
function stubIndexedDb(event: "success" | "error" | "blocked") {
  const names: string[] = [];
  vi.stubGlobal("indexedDB", {
    deleteDatabase: (name: string) => {
      names.push(name);
      const request = Object.assign(new EventTarget(), { error: null });
      queueMicrotask(() => request.dispatchEvent(new Event(event)));
      return request;
    },
  });
  return names;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createBrowserDatabase の clear", () => {
  // constraint: 取ったロックはテストの実行の間は返らないので、テストごとに空いた Web Locks に替える
  beforeEach(() => {
    vi.stubGlobal("navigator", {
      locks: {
        request: async (_name: string, _options: unknown, callback: (lock: unknown) => unknown) => {
          await callback({});
        },
      },
    });
  });

  it("保存する DB の IndexedDB の DB を、PGlite がマウントするパスの名前で消す", async () => {
    const names = stubIndexedDb("success");
    await createBrowserDatabase({ storageName: "node/a/b" }).clear();
    expect(names).toStrictEqual(["/pglite/node/a/b"]);
  });

  it("ほかのタブが DB を開いていて削除を止められたときは、誤りで失敗する", async () => {
    stubIndexedDb("blocked");
    await expect(createBrowserDatabase({ storageName: "node/a/b" }).clear()).rejects.toThrow(
      DELETE_BLOCKED,
    );
  });

  it("削除が失敗したときは、誤りで失敗する", async () => {
    stubIndexedDb("error");
    await expect(createBrowserDatabase({ storageName: "node/a/b" }).clear()).rejects.toThrow(
      "DB を消せない",
    );
  });

  it("保存しない DB は、IndexedDB に触れない", async () => {
    const names = stubIndexedDb("success");
    await createBrowserDatabase().clear();
    expect(names).toStrictEqual([]);
  });
});
