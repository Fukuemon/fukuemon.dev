import { parseFrameMessage } from "@fukuemon/playground-project/messages";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createSwitchRequests, listenToFrame, SWITCH_TIMEOUT_MS } from "./frame-link.adapter";

const ORIGIN = "https://play.example";
const frame = { name: "frame" };

const receive = () => {
  const messages: unknown[] = [];
  let listener: (event: { origin: string; source: unknown; data: unknown }) => void = () => {};
  listenToFrame((message) => messages.push(message), {
    source: () => frame,
    origin: ORIGIN,
    parse: parseFrameMessage,
    target: {
      addEventListener: (_type, added) => {
        listener = added;
      },
    },
  });
  const dispatch = (event: { origin?: string; source?: unknown; data: unknown }) =>
    listener({ origin: ORIGIN, source: frame, ...event });
  return { messages, dispatch };
};

const expand = { type: "expand", version: 1 };

describe("listenToFrame", () => {
  it("枠の origin と window から届いた、形の合うメッセージを渡すこと", () => {
    const { messages, dispatch } = receive();
    dispatch({ data: expand });
    expect(messages).toEqual([expand]);
  });

  it.each([
    ["許可しない origin", { origin: "https://evil.example", data: expand }],
    ["違う window", { source: { name: "other" }, data: expand }],
    ["window が無い", { source: null, data: expand }],
    ["知らない種類", { data: { type: "navigate", version: 1 } }],
    ["版の違い", { data: { type: "expand", version: 2 } }],
    ["余分なキー", { data: { ...expand, url: "https://evil.example" } }],
    ["文字列", { data: "expand" }],
  ])("%sのメッセージを捨てること", (_name, event) => {
    const { messages, dispatch } = receive();
    dispatch(event);
    expect(messages).toEqual([]);
  });
});

describe("createSwitchRequests", () => {
  afterEach(() => vi.useRealTimers());

  const requests = () => {
    let count = 0;
    return createSwitchRequests(() => `r${++count}`);
  };
  const result = (requestId: string) =>
    ({ type: "switch-result", version: 1, requestId, result: "ready" }) as const;

  it("最後の requestId の応答だけを使い、前の要求は superseded にすること", async () => {
    const waiter = requests();
    const first = waiter.request(() => {});
    const second = waiter.request(() => {});
    waiter.settle(result("r1"));
    waiter.settle(result("r2"));
    await expect(first).resolves.toEqual({ result: "superseded" });
    await expect(second).resolves.toEqual({ result: "ready" });
  });

  it("confirm の理由を渡すこと", async () => {
    const waiter = requests();
    const answer = waiter.request(() => {});
    waiter.settle({ ...result("r1"), result: "confirm", reason: "消えます" });
    await expect(answer).resolves.toEqual({ result: "confirm", reason: "消えます" });
  });

  it("5 秒応答が無いと timeout にすること", async () => {
    vi.useFakeTimers();
    const answer = requests().request(() => {});
    await vi.advanceTimersByTimeAsync(SWITCH_TIMEOUT_MS);
    await expect(answer).resolves.toEqual({ result: "timeout" });
  });
});
