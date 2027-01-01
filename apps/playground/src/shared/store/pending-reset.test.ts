import { describe, expect, it, vi } from "vitest";

import { createPendingReset } from "./pending-reset";

const setup = ({ dirty = false, apply = async () => undefined } = {}) => {
  const applied = vi.fn(apply);
  const onEnd = vi.fn();
  const pending = createPendingReset({ isDirty: () => dirty, apply: applied, onEnd });
  return { pending, applied, onEnd };
};

describe("createPendingReset", () => {
  it("確定待ちでないときの commit は、何も消さずに true を返す", async () => {
    const { pending, applied } = setup();

    await expect(pending.commit()).resolves.toBe(true);
    expect(applied).not.toHaveBeenCalled();
  });

  it("取り消すと、何も消さずに終わる", () => {
    const { pending, applied, onEnd } = setup();
    pending.start();
    pending.undo();

    expect([
      pending.state.getSnapshot(),
      applied.mock.calls.length,
      onEnd.mock.calls.length,
    ]).toEqual(["none", 0, 1]);
  });

  it("重ねて確定を呼んでも、消すのは 1 回だけで、後の呼び出しは false を返す", async () => {
    const { pending, applied } = setup();
    pending.start();

    const results = await Promise.all([pending.commit(), pending.commit()]);

    expect([results, applied.mock.calls.length, pending.commits.getSnapshot()]).toEqual([
      [true, false],
      1,
      1,
    ]);
  });

  it("DB を書き換えた後は確定せず、確認を求めて false を返す", async () => {
    const { pending, applied } = setup({ dirty: true });
    pending.start();

    await expect(pending.commit()).resolves.toBe(false);
    expect([
      pending.state.getSnapshot(),
      pending.confirmRequested.getSnapshot(),
      applied.mock.calls.length,
    ]).toEqual(["none", true, 0]);
  });

  it("消せなかったときは、表示を戻して failed にし、false を返す", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { pending } = setup({
      apply: async () => {
        throw new Error("消せない");
      },
    });
    pending.start();

    await expect(pending.commit()).resolves.toBe(false);
    expect([
      pending.state.getSnapshot(),
      pending.failed.getSnapshot(),
      pending.commits.getSnapshot(),
    ]).toEqual(["none", "other", 0]);
  });
});

describe("createPendingReset の失敗の理由", () => {
  it("消せなかったときは、failureOf の返す理由を failed に入れ、次の確定待ちで消す", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const pending = createPendingReset({
      isDirty: () => false,
      apply: () => Promise.reject(new Error("消せない")),
      failureOf: () => "in-use",
    });
    pending.start();
    await pending.commit();
    const failed = pending.failed.getSnapshot();
    pending.start();

    expect([failed, pending.failed.getSnapshot()]).toStrictEqual(["in-use", undefined]);
  });
});
