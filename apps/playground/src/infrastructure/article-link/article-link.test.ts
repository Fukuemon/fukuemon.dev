import { type FrameMessage, parseFrameMessage } from "@fukuemon/playground-project/messages";
import { describe, expect, it, vi } from "vitest";

import type { SwitchDecision } from "../../domain/project/article-switch.logic";
import { answerPrepareSwitch, listenToArticle, sendToArticle } from "./article-link";

const ORIGIN = "https://fukuemon.dev";
const message = { type: "set-theme", version: 1, theme: "dark" };
const parent = {};

/** 親を持つ枠の window に受け口を登録し、メッセージを 1 件届けて、受け付けた値を返す。 */
const deliver = (sent: { data?: unknown; origin?: string; source?: unknown }) => {
  const target = new EventTarget();
  const onMessage = vi.fn();
  listenToArticle(onMessage, {
    frame: {
      parent,
      addEventListener: (type, listener) =>
        target.addEventListener(type, (event) => {
          if (event instanceof MessageEvent) listener(event);
        }),
    },
    origin: ORIGIN,
  });
  const event = new MessageEvent("message");
  for (const [key, value] of Object.entries({
    data: message,
    origin: ORIGIN,
    source: parent,
    ...sent,
  }))
    Object.defineProperty(event, key, { value });
  target.dispatchEvent(event);
  return onMessage.mock.calls;
};

describe("listenToArticle", () => {
  it("記事の origin の親の window から届いたメッセージを渡す", () => {
    expect(deliver({})).toStrictEqual([[message]]);
  });

  it.each([
    ["ほかの origin", { origin: "https://preview.fukuemon.dev" }],
    ["記事の origin で始まる別の origin", { origin: "https://fukuemon.dev.example.com" }],
    ["空の origin", { origin: "null" }],
    ["親でない window", { source: {} }],
    ["送り元の window が無いもの", { source: null }],
    ["バージョンの違う data", { data: { ...message, version: 2 } }],
    ["知らない type の data", { data: { type: "reload", version: 1 } }],
    ["オブジェクトでない data", { data: "set-theme" }],
  ])("%s を捨てる", (_, sent) => {
    expect(deliver(sent)).toStrictEqual([]);
  });
});

describe("sendToArticle", () => {
  it("記事の origin を指定して親へ送る", () => {
    const postMessage = vi.fn();
    sendToArticle(
      { type: "expand", version: 1 },
      { frame: { parent: { postMessage } }, origin: ORIGIN },
    );
    expect(postMessage.mock.calls).toStrictEqual([[{ type: "expand", version: 1 }, ORIGIN]]);
  });
});

describe("answerPrepareSwitch", () => {
  const answer = async (requestId: string, prepare: () => Promise<SwitchDecision>) => {
    const send = vi.fn();
    await answerPrepareSwitch(requestId, prepare, send);
    return send.mock.calls.map(([sent]) => parseFrameMessage(sent));
  };

  it.each<SwitchDecision>([
    { result: "ready" },
    { result: "blocked" },
    { result: "confirm", reason: "消えます。" },
  ])("$result を、届いた requestId で返す", async (decision) => {
    await expect(answer("a", async () => decision)).resolves.toStrictEqual([
      { type: "switch-result", version: 1, requestId: "a", ...decision },
    ]);
  });

  it("後の要求の判定が先に終わっても、それぞれの requestId で返す", async () => {
    const send = vi.fn<(message: FrameMessage) => void>();
    let finish = (_decision: SwitchDecision) => {};
    const first = answerPrepareSwitch(
      "1",
      () => new Promise<SwitchDecision>((resolve) => (finish = resolve)),
      send,
    );
    await answerPrepareSwitch("2", async () => ({ result: "blocked" }), send);
    finish({ result: "ready" });
    await first;
    const answered = send.mock.calls.map(([sent]) =>
      sent.type === "switch-result" ? [sent.requestId, sent.result] : sent,
    );
    expect(answered).toStrictEqual([
      ["2", "blocked"],
      ["1", "ready"],
    ]);
  });

  it("判定が失敗したら、記事に確認を出させる", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const [sent] = await answer("a", async () => Promise.reject(new Error("失敗")));
    expect(sent).toMatchObject({ result: "confirm", requestId: "a" });
  });
});
