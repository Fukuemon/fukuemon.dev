import type { FrameMessage } from "@fukuemon/playground-project/messages";
import { describe, expect, it } from "vitest";

import { createArticleLink, sendToArticle } from "./article-connection";
import { listenToArticle } from "./article-link";

const ORIGIN = "https://fukuemon.dev";
const connect = { type: "connect", version: 1, controlsPanes: true } as const;
const state = {
  pane: "editor",
  boot: "idle",
  running: false,
  canRun: true,
  save: "saved",
} as const;

const create = () => {
  const sent: FrameMessage[] = [];
  const link = createArticleLink((message) => sent.push(message));
  return { link, sent };
};

describe("createArticleLink の知らせ", () => {
  it("connect の前は何も送らず、connect の直後に ready と state を順に送る", () => {
    const { link, sent } = create();
    const report = link.createReporter();
    const value = {
      project: "intro/hello",
      panes: [{ id: "editor", available: true } as const],
      state,
    };

    report(value);
    link.receive(connect);
    report(value);
    report(value);
    report({ ...value, state: { ...state, pane: "log" } });

    expect(sent.map((message) => message.type)).toStrictEqual(["ready", "state", "state"]);
  });
});

describe("記事でない送り元のメッセージ", () => {
  it.each([connect, { type: "show-pane", version: 1, pane: "log", focus: true }])(
    "$type を受けても、何も変わらない",
    (data) => {
      const { link } = create();
      const target = new EventTarget();
      const parent = {};
      listenToArticle(link.receive, {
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
        data,
        origin: "https://evil.example",
        source: parent,
      }))
        Object.defineProperty(event, key, { value });
      target.dispatchEvent(event);

      expect([link.connection.getSnapshot(), link.paneRequest.getSnapshot()]).toStrictEqual([
        undefined,
        undefined,
      ]);
    },
  );
});

describe("sendToArticle", () => {
  it("記事の origin を宛先にして、親の window にだけ送る", () => {
    const posted: unknown[][] = [];
    sendToArticle(
      { type: "expand", version: 1 },
      { frame: { parent: { postMessage: (...args) => posted.push(args) } }, origin: ORIGIN },
    );

    expect(posted).toStrictEqual([[{ type: "expand", version: 1 }, ORIGIN]]);
  });
});
