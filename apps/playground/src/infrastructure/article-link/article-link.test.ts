import { describe, expect, it, vi } from "vitest";

import { listenToArticle } from "./article-link";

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
