import { type FrameMessage, parseFrameMessage } from "@fukuemon/playground-project/messages";
import { describe, expect, it, vi } from "vitest";

import type { SwitchDecision } from "../../domain/project/article-switch.logic";
import { NOT_TYPING, type Typing } from "../../shared/layout/typing";
import { createStore } from "../../shared/store/store";
import { answerPrepareSwitch, createArticleLink, sendToArticle } from "./article-connection";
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

describe("createArticleLink の npm install の知らせ", () => {
  const value = {
    project: "intro/hello",
    panes: [{ id: "editor", available: true } as const],
    state,
  };
  const installs = (sent: FrameMessage[]) =>
    sent.flatMap((message) => (message.type === "install-state" ? [message.installing] : []));

  it("途中かどうかが変わったときだけ送り、接続し直すと途中のときだけ送り直す", () => {
    const { link, sent } = create();
    const report = link.createReporter();
    link.receive(connect);
    report(value);
    report({ ...value, installing: true });
    report({ ...value, installing: true });
    link.receive(connect);
    report({ ...value, installing: true });
    report({ ...value, installing: false });
    link.receive(connect);
    report({ ...value, installing: false });

    expect(installs(sent)).toStrictEqual([true, true, false]);
  });
});

describe("createArticleLink の枠の帯の知らせ", () => {
  const value = {
    project: "intro/hello",
    panes: [{ id: "editor", available: true } as const],
    state,
  };
  const place = { type: "place-actions", version: 1, inFrame: true, request: 1 } as const;
  const placedCount = (sent: FrameMessage[]) =>
    sent.filter((message) => message.type === "actions-placed").length;

  it("place-actions を受けた後の描画で、actions-placed を 1 回だけ送る", () => {
    const { link, sent } = create();
    const report = link.createReporter();
    link.receive(connect);
    report(value);
    const before = placedCount(sent);
    link.receive(place);
    report(value);
    report(value);

    expect([before, placedCount(sent)]).toStrictEqual([0, 1]);
  });

  it("要求の番号が進むたびに、同じ番号を付けて応答し直す", () => {
    const { link, sent } = create();
    const report = link.createReporter();
    link.receive(connect);
    link.receive(place);
    report(value);
    link.receive({ ...place, inFrame: false, request: 2 });
    link.receive({ ...place, request: 3 });
    report(value);

    expect(
      sent.flatMap((message) => (message.type === "actions-placed" ? [message.request] : [])),
    ).toStrictEqual([1, 3]);
  });

  it.each([
    ["ペインを切り替えない記事", { ...connect, controlsPanes: false }, place],
    ["帯に出さないよう求めた記事", connect, { ...place, inFrame: false }],
  ])("%sには、actions-placed を送らない", (_, connection, request) => {
    const { link, sent } = create();
    const report = link.createReporter();
    link.receive(connection);
    link.receive(request);
    report(value);

    expect(placedCount(sent)).toBe(0);
  });
});

describe("createArticleLink の「✕」の知らせ", () => {
  const value = {
    project: "intro/hello",
    panes: [{ id: "editor", available: true } as const],
    state,
    closable: true,
  };
  const wide = { ...connect, controlsPanes: false };
  const place = { type: "place-close", version: 1, inFrame: true } as const;
  const placedCount = (sent: FrameMessage[]) =>
    sent.filter((message) => message.type === "close-placed").length;

  it("place-close を受けた後の描画で close-placed を 1 回だけ送り、接続し直すと送り直す", () => {
    const { link, sent } = create();
    const report = link.createReporter();
    link.receive(wide);
    report(value);
    const before = placedCount(sent);
    link.receive(place);
    report(value);
    report(value);
    const first = placedCount(sent);
    link.receive(wide);
    report(value);
    link.receive(place);
    report(value);

    expect([before, first, placedCount(sent)]).toStrictEqual([0, 1, 2]);
  });

  it.each([
    ["place-close を知らせない記事", [wide], value],
    ["「✕」を出さないよう求めた記事", [wide, { ...place, inFrame: false }], value],
    ["帯の無い画面", [wide, place], { ...value, closable: false }],
    ["ペインを切り替える記事", [connect, place], value],
  ] as const)("%sには、close-placed を送らない", (_, received, report) => {
    const { link, sent } = create();
    const send = link.createReporter();
    for (const message of received) link.receive(message);
    send(report);

    expect(placedCount(sent)).toBe(0);
  });

  it("closePane は、教材の ID を付けた close-pane を送る", () => {
    const { link, sent } = create();
    link.closePane("intro/hello");

    expect(sent).toStrictEqual([{ type: "close-pane", version: 1, project: "intro/hello" }]);
  });
});

describe("記事のバーが覆う高さの知らせ", () => {
  const value = {
    project: "intro/hello",
    panes: [{ id: "editor", available: true } as const],
    state,
  };
  const room = { type: "set-bottom-room", version: 1, height: 70 } as const;
  const placedCount = (sent: FrameMessage[]) =>
    sent.filter((message) => message.type === "bottom-room-placed").length;

  it("set-bottom-room を受けた後の描画で bottom-room-placed を 1 回だけ送り、接続し直すと送り直す", () => {
    const { link, sent } = create();
    const report = link.createReporter();
    link.receive(connect);
    report(value);
    const before = placedCount(sent);
    link.receive(room);
    report(value);
    report(value);
    const first = placedCount(sent);
    link.receive(connect);
    report(value);
    const reconnected = placedCount(sent);
    link.receive(room);
    report(value);

    expect([before, first, reconnected, placedCount(sent)]).toStrictEqual([0, 1, 1, 2]);
  });

  it("ペインを切り替えない記事には、bottom-room-placed を送らない", () => {
    const { link, sent } = create();
    const report = link.createReporter();
    link.receive({ ...connect, controlsPanes: false });
    link.receive(room);
    report(value);

    expect(placedCount(sent)).toBe(0);
  });
});

describe("入力中の知らせ", () => {
  const setTyping = { type: "set-typing", version: 1, typing: true, hideFileTabs: true } as const;
  const connectArticle = { type: "connect", version: 1, controlsPanes: true } as const;

  it("set-typing を受けると入力中にし、connect を受け直すと戻す", () => {
    const typing = createStore<Typing>(NOT_TYPING);
    const link = createArticleLink(() => undefined, typing);
    link.receive(setTyping);
    expect(typing.getSnapshot()).toStrictEqual({ typing: true, hideFileTabs: true });
    link.receive(connectArticle);
    expect(typing.getSnapshot()).toStrictEqual(NOT_TYPING);
  });

  it.each([
    ["記事の origin", ORIGIN, true],
    ["記事でない origin", "https://evil.example", false],
  ])("%s から届いた set-typing", (_, origin, applied) => {
    const typing = createStore<Typing>(NOT_TYPING);
    const link = createArticleLink(() => undefined, typing);
    const parent = {};
    let receive: (event: MessageEvent) => void = () => undefined;
    listenToArticle(link.receive, {
      frame: { parent, addEventListener: (_type, listener) => (receive = listener) },
      origin: ORIGIN,
    });
    const event = new MessageEvent("message");
    for (const [key, value] of Object.entries({ data: setTyping, origin, source: parent }))
      Object.defineProperty(event, key, { value });
    receive(event);
    expect(typing.getSnapshot().typing).toBe(applied);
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

describe("記事からの操作の登録", () => {
  const run = { type: "run", version: 1 } as const;

  it("登録を外した後に届いた操作は捨てる", () => {
    const { link } = create();
    const handler = vi.fn();
    const unregister = link.onCommand("run", handler);

    link.receive(run);
    unregister();
    link.receive(run);

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("置き換わった前の登録を外しても、後の登録は残る", () => {
    const { link } = create();
    const previous = vi.fn();
    const next = vi.fn();
    const unregisterPrevious = link.onCommand("run", previous);
    link.onCommand("run", next);

    unregisterPrevious();
    link.receive(run);

    expect([previous.mock.calls.length, next.mock.calls.length]).toStrictEqual([0, 1]);
  });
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

describe("記事のウィンドウの高さの知らせ", () => {
  it("set-window-height を受けた値を持つ", () => {
    const lowWindow = createStore(false);
    const link = createArticleLink(() => undefined, createStore<Typing>(NOT_TYPING), lowWindow);
    link.receive({ type: "set-window-height", version: 1, low: true });
    expect(lowWindow.getSnapshot()).toBe(true);
    link.receive({ type: "set-window-height", version: 1, low: false });
    expect(lowWindow.getSnapshot()).toBe(false);
  });
});
