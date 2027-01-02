import type { DatabaseStatus } from "@fukuemon/sql-runtime";
import { describe, expect, it, vi } from "vitest";

import { createStore } from "../store/store";
import { takeoverOf } from "./takeover.adapter";

const source = (taken: boolean) => ({
  status: createStore<DatabaseStatus>({ kind: "in-use" }),
  takeOver: vi.fn(async () => taken),
});

describe("takeoverOf", () => {
  it("切り替えている間に重ねて呼ぶと、1 回だけ引き継ぎ、成功の回数を 1 増やす", async () => {
    const database = source(true);
    const takeover = takeoverOf(database);
    const first = takeover.take();
    const during = takeover.state.getSnapshot();
    await Promise.all([first, takeoverOf(database).take()]);
    expect({
      during,
      after: takeover.state.getSnapshot(),
      calls: database.takeOver.mock.calls.length,
    }).toStrictEqual({
      during: { phase: "taking", count: 0 },
      after: { phase: "idle", count: 1 },
      calls: 1,
    });
  });

  it("応答が無かった後に DB を使えるようになると、応答が無い状態を解く", async () => {
    const database = source(false);
    const takeover = takeoverOf(database);
    await takeover.take();
    const unanswered = takeover.state.getSnapshot().phase;
    database.status.set({ kind: "ready" });
    expect({ unanswered, after: takeover.state.getSnapshot().phase }).toStrictEqual({
      unanswered: "unanswered",
      after: "idle",
    });
  });
});
