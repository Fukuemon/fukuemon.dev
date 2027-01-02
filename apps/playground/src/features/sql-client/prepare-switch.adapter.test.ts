import type { SqlResponse } from "@fukuemon/sql-runtime";
import { describe, expect, it, vi } from "vitest";

import { createStore } from "../../shared/store/store";
import { fakeSqlSession } from "./fake-session.adapter";
import { prepareSqlSwitch } from "./prepare-switch.adapter";
import { type SqlSession, createSqlSession } from "./session.adapter";

const project = {
  tool: "sql",
  version: "v1",
  files: { "query.sql": "select 1;" },
  open: "query.sql",
} as const;

const response: SqlResponse = { results: [], ms: 1 };

/** 実物のセッションを、DB と保存先だけを偽物にして作る。 */
const real = (save: () => Promise<void> = async () => undefined) => {
  const run = vi.fn(async () => response);
  const clear = vi.fn(async () => undefined);
  const removeSaved = vi.fn(async () => undefined);
  const session = createSqlSession(
    project,
    () => ({
      status: createStore({ kind: "ready" }),
      phase: createStore({ kind: "ready" }),
      load: async () => {},
      run,
      clear,
      exchange: async () => ({ message: new Uint8Array() }),
      close: () => undefined,
      claim: async () => undefined,
      claimed: () => true,
      takeOver: async () => true,
      onClaim: () => undefined,
      probe: async () => undefined,
    }),
    {
      saved: { kind: "empty" },
      storage: {
        load: async () => ({ kind: "empty" }),
        save,
        clear: removeSaved,
      },
    },
    { register: () => () => undefined },
  );
  return { session, run, clear, removeSaved };
};

const decide = async (overrides: Partial<SqlSession>) =>
  (await prepareSqlSwitch(fakeSqlSession(overrides))).result;

describe("prepareSqlSwitch", () => {
  it("消えるデータが無ければ ready にする", async () => {
    await expect(decide({})).resolves.toBe("ready");
  });

  it.each(["databaseWritten", "inTransaction", "running", "queryUnsaved", "saveFailed"] as const)(
    "%s のときは confirm にする",
    async (key) => {
      await expect(decide({ [key]: createStore(true) })).resolves.toBe("confirm");
    },
  );

  it.each(["failed", "unavailable"] as const)(
    "保存の結末が %s なら confirm にする",
    async (result) => {
      await expect(decide({ save: async () => result })).resolves.toBe("confirm");
    },
  );

  it("SQL は実行せずに保存する", async () => {
    const { session, run } = real();
    session.setQuery("select 2;");

    await expect(prepareSqlSwitch(session)).resolves.toStrictEqual({ result: "ready" });

    expect([run.mock.calls.length, session.queryUnsaved.getSnapshot()]).toStrictEqual([0, false]);
  });

  it("保存の途中は、書き終えてから ready にする", async () => {
    let finish = () => {};
    const { session } = real(() => new Promise<void>((resolve) => (finish = resolve)));
    session.setQuery("select 2;");
    void session.save();
    let decided: unknown;
    const decision = prepareSqlSwitch(session).then((value) => (decided = value));
    await new Promise((resolve) => setTimeout(resolve));
    expect(decided).toBeUndefined();

    finish();
    await decision;

    expect(decided).toStrictEqual({ result: "ready" });
  });

  it("確定待ちの間は、戻し終えてから ready にする", async () => {
    const { session, removeSaved, clear } = real();
    session.pendingReset.start();

    await expect(prepareSqlSwitch(session)).resolves.toStrictEqual({ result: "ready" });

    expect([removeSaved.mock.calls.length, clear.mock.calls.length]).toStrictEqual([1, 0]);
    expect(session.pendingReset.state.getSnapshot()).toBe("none");
  });

  it("保存の間に始まった確定待ちは、戻し終えてから ready にする", async () => {
    let finish = () => {};
    const { session, removeSaved } = real(() => new Promise<void>((resolve) => (finish = resolve)));
    session.setQuery("select 2;");

    const decision = prepareSqlSwitch(session);
    await new Promise((resolve) => setTimeout(resolve));
    session.pendingReset.start();
    finish();

    await expect(decision).resolves.toStrictEqual({ result: "ready" });
    expect(removeSaved.mock.calls.length).toBe(1);
    expect(session.pendingReset.state.getSnapshot()).toBe("none");
  });

  it("確認の文は、SQL で変えたデータも消えることを伝える", async () => {
    await expect(
      prepareSqlSwitch(fakeSqlSession({ databaseWritten: createStore(true) })),
    ).resolves.toStrictEqual({
      result: "confirm",
      reason: "切り替えると、保存していない変更や、SQL で変えたデータは消えます。",
    });
  });

  it("確定で DB の書き換えが分かったら、何も消さずに blocked にする", async () => {
    const { session, removeSaved, clear } = real();
    session.pendingReset.start();
    const written = vi.spyOn(session.databaseWritten, "getSnapshot").mockReturnValue(true);

    await expect(prepareSqlSwitch(session)).resolves.toStrictEqual({ result: "blocked" });

    written.mockRestore();
    expect([removeSaved.mock.calls.length, clear.mock.calls.length]).toStrictEqual([0, 0]);
    expect(session.pendingReset.confirmRequested.getSnapshot()).toBe(true);
  });

  it("確定待ちの間の保存と実行は、確定してから働く", async () => {
    const saving = real();
    saving.session.pendingReset.start();
    await expect(saving.session.save()).resolves.toBe("saved");
    const running = real();
    running.session.pendingReset.start();
    await expect(running.session.execute("select 1;")).resolves.toStrictEqual(response);

    expect([saving, running].map(({ removeSaved }) => removeSaved.mock.calls.length)).toStrictEqual(
      [1, 1],
    );
    expect(running.run.mock.calls).toStrictEqual([["select 1;"]]);
  });
});

describe("SqlSession.executed", () => {
  it("SQL を DB に送るまで false で、送ると true になる", async () => {
    const { session } = real();
    session.setQuery("select 2;");
    await session.save();
    expect(session.executed.getSnapshot()).toBe(false);

    await session.execute("select 2;");

    expect(session.executed.getSnapshot()).toBe(true);
  });

  it("確定できずに実行をやめたときは false のままにする", async () => {
    const { session, run } = real();
    session.pendingReset.start();
    vi.spyOn(session.databaseWritten, "getSnapshot").mockReturnValue(true);

    await session.execute("select 1;");

    expect([run.mock.calls.length, session.executed.getSnapshot()]).toStrictEqual([0, false]);
  });
});
