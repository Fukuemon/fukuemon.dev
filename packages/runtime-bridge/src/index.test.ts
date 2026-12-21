import { DATABASE_SOCKET_PATH } from "@fukuemon/node-runtime";
import { describe, expect, it, vi } from "vitest";

import { createRuntimeBridge } from "./index";
import { createFakeDatabase, createFakeNode, flush } from "./test/fakes";

const sqlOf = (fake = createFakeDatabase()) => ({
  ...fake.database,
  status: { subscribe: () => () => undefined, getSnapshot: () => ({ kind: "ready" as const }) },
  run: async () => ({ results: [], ms: 0 }),
});

describe("createRuntimeBridge", () => {
  it("node と sql の両方を登録したときだけ、DB のつなぎを張る", async () => {
    const bridge = createRuntimeBridge({ relay: "relay()" });
    const { node, started } = createFakeNode();
    bridge.register("node", node);
    await flush();
    const beforeSql = started.length;
    bridge.register("sql", sqlOf());
    await flush();
    expect({ beforeSql, started }).toStrictEqual({
      beforeSql: 0,
      started: [{ name: "db-relay.mjs", source: "relay()", args: [DATABASE_SOCKET_PATH] }],
    });
  });

  it("既定の中継のスクリプトは、束ねた中継のプロセスである", async () => {
    const bridge = createRuntimeBridge();
    const { node, started } = createFakeNode();
    bridge.register("node", node);
    bridge.register("sql", sqlOf());
    await flush();
    expect(started[0]?.source).toContain("@@fd:pg ");
  });

  it("ready は、張ったつなぎの中継が待ち受けるまで待つ", async () => {
    const bridge = createRuntimeBridge({ relay: "relay()" });
    const { node, script } = createFakeNode();
    bridge.register("node", node);
    bridge.register("sql", sqlOf());
    let ready = false;
    const waiting = bridge.ready().then(() => {
      ready = true;
    });
    await flush();
    const before = ready;
    script.emit({ ready: true });
    await waiting;
    expect({ before, after: ready }).toStrictEqual({ before: false, after: true });
  });

  it("つなぎを張れないときは、ログに出し、ready は待つのをやめる", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const bridge = createRuntimeBridge({ relay: "relay()" });
    const { node, script } = createFakeNode();
    bridge.register("node", node);
    bridge.register("sql", sqlOf());
    await flush();
    script.finish(1);
    await bridge.ready();
    await flush();
    expect(error).toHaveBeenCalledWith("DB のつなぎを張れない", expect.any(Error));
    error.mockRestore();
  });

  it("つなぎが無いときの ready は、すぐに解決する", async () => {
    await expect(createRuntimeBridge().ready()).resolves.toBeUndefined();
  });

  it("node を登録し直すと、前のつなぎを外して張り直す", async () => {
    const bridge = createRuntimeBridge({ relay: "relay()" });
    const first = createFakeNode();
    const second = createFakeNode();
    bridge.register("sql", sqlOf());
    bridge.register("node", first.node);
    await flush();
    bridge.register("node", second.node);
    await flush();
    expect({
      firstKilled: first.script.state.killed,
      secondStarted: second.started.length,
    }).toStrictEqual({ firstKilled: true, secondStarted: 1 });
  });

  it("外す関数で、つなぎを外す。登録し直した後の古い外す関数は、何もしない", async () => {
    const bridge = createRuntimeBridge({ relay: "relay()" });
    const first = createFakeNode();
    const second = createFakeNode();
    bridge.register("sql", sqlOf());
    const unregisterFirst = bridge.register("node", first.node);
    const unregisterSecond = bridge.register("node", second.node);
    await flush();
    unregisterFirst();
    const afterStale = second.script.state.killed;
    unregisterSecond();
    expect({ afterStale, afterCurrent: second.script.state.killed }).toStrictEqual({
      afterStale: false,
      afterCurrent: true,
    });
  });

  it("dispose で、つなぎを外し、登録を消す", async () => {
    const bridge = createRuntimeBridge({ relay: "relay()" });
    const { node, script } = createFakeNode();
    bridge.register("node", node);
    bridge.register("sql", sqlOf());
    await flush();
    bridge.dispose();
    const next = createFakeNode();
    bridge.register("node", next.node);
    await flush();
    expect({ killed: script.state.killed, restarted: next.started.length }).toStrictEqual({
      killed: true,
      restarted: 0,
    });
  });
});
