import { describe, expect, it, vi } from "vitest";

import type { ManualSaveResult } from "../../../shared/lib/manual-save";
import { createStore } from "../../../shared/store/store";
import { fakeNodeSession } from "./fake-session.adapter";
import { prepareNodeSwitch } from "./prepare-switch.adapter";
import type { NodeSession } from "./session.adapter";

const run = async (overrides: Partial<NodeSession>) => {
  const saveForSwitch = vi.fn(async (): Promise<ManualSaveResult> => "saved");
  const session = fakeNodeSession({ saveForSwitch, ...overrides });
  return { session, decision: await prepareNodeSwitch(session) };
};

describe("prepareNodeSwitch", () => {
  it("保存できて、消えるデータが無ければ ready にする", async () => {
    await expect(run({})).resolves.toMatchObject({ decision: { result: "ready" } });
  });

  it.each(["failed", "over-limit", "unavailable"] as const)(
    "保存の結末が %s なら confirm にする",
    async (result) => {
      const { decision } = await run({ saveForSwitch: async () => result });
      expect(decision.result).toBe("confirm");
    },
  );

  it.each(["savePending", "saveFailed", "overLimit"] as const)(
    "保存の後も %s が立っていれば confirm にする",
    async (key) => {
      const { decision } = await run({ [key]: createStore(true) });
      expect(decision.result).toBe("confirm");
    },
  );

  it("確認の文は、保存していない変更が消えることだけを伝える", async () => {
    const { decision } = await run({ savePending: createStore(true) });
    expect(decision).toStrictEqual({
      result: "confirm",
      reason: "切り替えると、保存していない変更は消えます。",
    });
  });

  it("戻せなかったときは、保存せずに confirm にする", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const saveForSwitch = vi.fn(async (): Promise<ManualSaveResult> => "saved");
    const session = fakeNodeSession({
      saveForSwitch,
      reset: async () => Promise.reject(new Error("失敗")),
    });
    session.pendingReset.start();

    await expect(prepareNodeSwitch(session)).resolves.toMatchObject({ result: "confirm" });
    expect(saveForSwitch).not.toHaveBeenCalled();
  });

  it("ほかの操作が確定している途中は、終わるまで待ってから保存する", async () => {
    let finish = () => {};
    const saveForSwitch = vi.fn(async (): Promise<ManualSaveResult> => "saved");
    const session = fakeNodeSession({
      saveForSwitch,
      reset: () => new Promise<void>((resolve) => (finish = resolve)),
    });
    session.pendingReset.start();
    void session.pendingReset.commit();

    const decision = prepareNodeSwitch(session);
    await Promise.resolve();
    expect(saveForSwitch).not.toHaveBeenCalled();
    finish();

    await expect(decision).resolves.toStrictEqual({ result: "ready" });
    expect(saveForSwitch).toHaveBeenCalledTimes(1);
  });
});
