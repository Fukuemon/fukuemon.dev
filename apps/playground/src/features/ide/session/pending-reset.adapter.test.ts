import { describe, expect, it, vi } from "vitest";

import { createNodePendingReset } from "./pending-reset.adapter";
import { createDraftFiles } from "./save/draft-files.adapter";

/** failing のパスへの書き込みと名前の変更が失敗する当て先を持つ確定待ち。 */
const setup = (failing: readonly string[]) => {
  const target = createDraftFiles({ "a.js": "", "b.js": "", "c.js": "" });
  const fail = (path: string) => {
    if (failing.includes(path)) throw new Error("当てられない");
  };
  const pending = createNodePendingReset({
    initialFiles: { "a.js": "", "b.js": "", "c.js": "" },
    isDirty: () => false,
    reset: async () => undefined,
    discard: async () => undefined,
    currentFiles: async () => ({
      ...target.files,
      write: async (path, contents) => {
        fail(path);
        await target.files.write(path, contents);
      },
      rename: async (from, to) => {
        fail(from);
        await target.files.rename(from, to);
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
    const { pending, target, edit } = setup(["a.js", "c.js"]);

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
    const { pending, edit } = setup(["a.js"]);
    await edit((files) => files.write("a.js", "1"));
    expect(pending.failedPaths.getSnapshot()).toStrictEqual(["a.js"]);

    pending.start();

    expect(pending.failedPaths.getSnapshot()).toStrictEqual([]);
  });
});
