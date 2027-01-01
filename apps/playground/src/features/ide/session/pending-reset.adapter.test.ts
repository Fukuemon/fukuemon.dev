import { describe, expect, it, vi } from "vitest";

import { createNodePendingReset } from "./pending-reset.adapter";
import { createDraftFiles } from "./save/draft-files.adapter";

type DraftOperations = ReturnType<typeof createDraftFiles>["files"];

/** failing の操作（「write a.js」の形）が失敗する当て先を持つ確定待ち。once のときは、各操作の 1 回目だけが失敗する。 */
const setup = (failing: readonly string[], { once = false } = {}) => {
  const target = createDraftFiles({ "a.js": "", "b.js": "", "c.js": "" });
  const failed = new Set<string>();
  const fail = (operation: string) => {
    if (!failing.includes(operation) || (once && failed.has(operation))) return;
    failed.add(operation);
    throw new Error("当てられない");
  };
  const pending = createNodePendingReset({
    initialFiles: { "a.js": "", "b.js": "", "c.js": "" },
    isDirty: () => false,
    reset: async () => undefined,
    discard: async () => undefined,
    currentFiles: async () => ({
      ...target.files,
      write: async (path, contents) => {
        fail(`write ${path}`);
        await target.files.write(path, contents);
      },
      createDirectory: async (path) => {
        fail(`createDirectory ${path}`);
        await target.files.createDirectory(path);
      },
      rename: async (from, to) => {
        fail(`rename ${from}`);
        await target.files.rename(from, to);
      },
      remove: async (path) => {
        fail(`remove ${path}`);
        await target.files.remove(path);
      },
    }),
    applySql: () => undefined,
  });
  const edit = async (
    operate: (files: NonNullable<ReturnType<typeof pending.files.getSnapshot>>) => Promise<unknown>,
  ) => {
    pending.start();
    const files = pending.files.getSnapshot();
    if (!files) throw new Error("確定待ちのファイルが無い");
    await operate(files);
    await vi.waitFor(() => expect(pending.state.getSnapshot()).toBe("none"));
  };
  return { pending, target, edit };
};

describe("createNodePendingReset の書き換えの当て直し", () => {
  it("当てられないパスを重ねずに残し、後の書き換えは当てる", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { pending, target, edit } = setup(["write a.js", "rename c.js"]);

    await edit((files) =>
      Promise.all([
        files.write("a.js", "1"),
        files.write("a.js", "2"),
        files.write("b.js", "3"),
        files.rename("c.js", "d.js"),
      ]),
    );

    expect(pending.failedPaths.getSnapshot()).toStrictEqual(["a.js", "c.js"]);
    await expect(target.files.read("b.js")).resolves.toBe("3");
  });

  it("次の確定待ちを始めると、残したパスを空にする", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { pending, edit } = setup(["write a.js"]);
    await edit((files) => files.write("a.js", "1"));
    expect(pending.failedPaths.getSnapshot()).toStrictEqual(["a.js"]);

    pending.start();

    expect(pending.failedPaths.getSnapshot()).toStrictEqual([]);
  });

  it("書き込みの失敗は、後の同じパスへの書き込みが成功すると外す", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { pending, target, edit } = setup(["write a.js"], { once: true });

    await edit((files) => Promise.all([files.write("a.js", "1"), files.write("a.js", "2")]));

    expect(pending.failedPaths.getSnapshot()).toStrictEqual([]);
    await expect(target.files.read("a.js")).resolves.toBe("2");
  });

  it.each<[string, string, (files: DraftOperations) => Promise<unknown>[]]>([
    ["rename", "a.js", (files) => [files.rename("a.js", "d.js")]],
    // constraint: 確定待ちの表はフォルダーへの書き込みを受けないので、先に削除する
    ["createDirectory", "x", (files) => [files.createDirectory("x"), files.remove("x")]],
    ["remove", "a.js", (files) => [files.remove("a.js")]],
  ])("%s の失敗は、後の書き込みが成功しても残す", async (operation, path, operate) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { pending, edit } = setup([`${operation} ${path}`], { once: true });

    await edit((files) => Promise.all([...operate(files), files.write(path, "2")]));

    expect(pending.failedPaths.getSnapshot()).toStrictEqual([path]);
  });

  it("書き込みと名前の変更の両方が失敗したパスは、後の書き込みが成功しても残す", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { pending, edit } = setup(["write a.js", "rename a.js"], { once: true });

    await edit((files) =>
      Promise.all([
        files.write("a.js", "1"),
        files.rename("a.js", "d.js"),
        files.write("a.js", "2"),
      ]),
    );

    expect(pending.failedPaths.getSnapshot()).toStrictEqual(["a.js"]);
  });
});
