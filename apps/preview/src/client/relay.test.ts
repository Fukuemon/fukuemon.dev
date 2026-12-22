// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import { waitForActivation, type Registration } from "./activation";
import { startRelay, type RelayDeps } from "./relay";

const ORIGIN = "https://preview.example.test";
const TOOL = "https://play.example.test";
const URL_5173 = `${ORIGIN}/__uk/5173/a`;

function setup() {
  const posted = vi.fn<(message: unknown, origin: string, transfer?: Transferable[]) => void>();
  const parent: RelayDeps["parent"] = { postMessage: posted };
  const frame = document.createElement("iframe");
  document.body.replaceChildren(frame);
  const page = new EventTarget();
  const workers = Object.assign(new EventTarget(), { startMessages: vi.fn<() => void>() });
  const { promise: activated, resolve: activate } = Promise.withResolvers<void>();
  startRelay({
    origin: ORIGIN,
    port: 5173,
    relayId: "id",
    allowedOrigins: [TOOL],
    parent,
    frame,
    page,
    workers,
    activated,
  });
  const receive = (source: unknown, origin: string, data: unknown, ports: MessagePort[] = []) => {
    const event = new MessageEvent("message", { origin, data, ports });
    Object.defineProperty(event, "source", { value: source });
    page.dispatchEvent(event);
  };
  const open = (origin: string = TOOL, url: string = URL_5173, source: unknown = parent) =>
    receive(source, origin, { type: "preview:open", url });
  const fromWorker = (data: unknown, ports: MessagePort[] = []) =>
    workers.dispatchEvent(new MessageEvent("message", { data, ports }));
  const load = () => frame.dispatchEvent(new Event("load"));
  const ready = async () => {
    activate();
    await activated;
  };
  return { posted, parent, frame, receive, open, fromWorker, load, ready, workers };
}

describe("preview:open と preview:loaded", () => {
  it("Service Worker が有効になるまで URL を保持し、読み込みの完了を知らせる", async () => {
    const relay = setup();
    relay.open();
    expect(relay.frame.getAttribute("src")).toBeNull();
    relay.load();
    expect(relay.posted).not.toHaveBeenCalled();
    await relay.ready();
    expect(relay.frame.src).toBe(URL_5173);
    relay.load();
    expect(relay.posted).toHaveBeenCalledExactlyOnceWith({ type: "preview:loaded" }, TOOL);
  });

  it("有効になった後に届いた URL は、すぐに開く", async () => {
    const relay = setup();
    await relay.ready();
    relay.open();
    expect(relay.frame.src).toBe(URL_5173);
  });

  it.each([
    ["https://evil.example.test", URL_5173],
    [TOOL, "https://evil.example.test/__uk/5173/"],
    [TOOL, `${ORIGIN}/__uk/5174/`],
    [TOOL, `${ORIGIN}/`],
    [TOOL, "not a url"],
  ])("%s からの %s は無視する", async (origin, url) => {
    const relay = setup();
    await relay.ready();
    relay.open(origin, url);
    expect(relay.frame.getAttribute("src")).toBeNull();
    relay.fromWorker({ type: "preview:request" });
    expect(relay.posted).not.toHaveBeenCalled();
  });

  it("親でない窓、形の違うメッセージは無視する", async () => {
    const relay = setup();
    await relay.ready();
    relay.open(TOOL, URL_5173, window);
    relay.receive(relay.parent, TOOL, "preview:open");
    relay.receive(relay.parent, TOOL, { type: "preview:open" });
    relay.receive(relay.parent, TOOL, { type: "preview:open", url: 1 });
    relay.receive(null, TOOL, { type: "preview:open", url: URL_5173 });
    expect(relay.frame.getAttribute("src")).toBeNull();
  });

  it("確認した origin は、後のメッセージで置き換えない", async () => {
    const relay = setup();
    await relay.ready();
    relay.open();
    relay.open("https://evil.example.test", `${ORIGIN}/__uk/5173/evil`);
    expect(relay.frame.src).toBe(URL_5173);
    relay.load();
    expect(relay.posted).toHaveBeenLastCalledWith({ type: "preview:loaded" }, TOOL);
  });
});

describe("内側の iframe からの転送", () => {
  it("コンソールの記録を、確認した origin を宛先にして親へ送る", async () => {
    const relay = setup();
    const record = { type: "fukuemon:console", level: "log" };
    relay.receive(relay.frame.contentWindow, ORIGIN, record);
    expect(relay.posted).not.toHaveBeenCalled();
    relay.open();
    relay.receive(relay.frame.contentWindow, ORIGIN, record);
    expect(relay.posted).toHaveBeenCalledExactlyOnceWith(record, TOOL);
  });

  it("WebSocket の接続は、MessagePort を添えて親へ送る", () => {
    const relay = setup();
    relay.open();
    const { port1 } = new MessageChannel();
    const data = { type: "preview:ws-open", path: "/", protocols: [] };
    relay.receive(relay.frame.contentWindow, ORIGIN, data, [port1]);
    expect(relay.posted).toHaveBeenCalledExactlyOnceWith(data, TOOL, [port1]);
  });

  it("別の origin の内側の窓と、ほかの種類は転送しない", () => {
    const relay = setup();
    relay.open();
    const source = relay.frame.contentWindow;
    relay.receive(source, "https://evil.example.test", { type: "fukuemon:console" });
    relay.receive(source, ORIGIN, { type: "preview:loaded" });
    expect(relay.posted).not.toHaveBeenCalled();
  });
});

describe("Service Worker からのメッセージ", () => {
  it("受信を始め、識別子と内側の URL を答える", async () => {
    const relay = setup();
    expect(relay.workers.startMessages).toHaveBeenCalled();
    const { port1, port2 } = new MessageChannel();
    const answered = new Promise((resolve) => {
      port2.addEventListener("message", ({ data }) => resolve(data));
      port2.start();
    });
    relay.fromWorker({ type: "relay:who" }, [port1]);
    await expect(answered).resolves.toStrictEqual({
      relayId: "id",
      href: "about:blank",
      clientIds: [],
    });
  });

  it("内側の URL を読めないときは空にする", async () => {
    const relay = setup();
    Object.defineProperty(relay.frame, "contentWindow", {
      get: () => {
        throw new DOMException("cross-origin", "SecurityError");
      },
    });
    const { port1, port2 } = new MessageChannel();
    const answered = new Promise((resolve) => {
      port2.addEventListener("message", ({ data }) => resolve(data));
      port2.start();
    });
    relay.fromWorker({ type: "relay:who" }, [port1]);
    await expect(answered).resolves.toStrictEqual({ relayId: "id", href: "", clientIds: [] });
  });

  it("知らされたクライアントの ID を覚えて答え、上限を超えたら古いものから忘れる", async () => {
    const relay = setup();
    relay.fromWorker({ type: "relay:claim", clientIds: ["old", 1] });
    relay.fromWorker({ type: "relay:claim" });
    const ids = Array.from({ length: 1000 }, (_, index) => `id-${index}`);
    relay.fromWorker({ type: "relay:claim", clientIds: ids });
    const { port1, port2 } = new MessageChannel();
    const answered = new Promise((resolve) => {
      port2.addEventListener("message", ({ data }) => resolve(data));
      port2.start();
    });
    relay.fromWorker({ type: "relay:who" }, [port1]);
    await expect(answered).resolves.toMatchObject({ clientIds: ids });
    expect(relay.posted).not.toHaveBeenCalled();
  });

  it("要求の本文は、Transferable の一覧に入れる", () => {
    const relay = setup();
    relay.open();
    const { port1 } = new MessageChannel();
    const body = new ArrayBuffer(1);
    relay.fromWorker({ type: "preview:request", body }, [port1]);
    expect(relay.posted).toHaveBeenCalledExactlyOnceWith({ type: "preview:request", body }, TOOL, [
      port1,
      body,
    ]);
  });

  it.each([true, false])("要求の navigate が %s のまま親へ送る", (navigate) => {
    const relay = setup();
    relay.open();
    const { port1 } = new MessageChannel();
    const request = { type: "preview:request", navigate };
    relay.fromWorker(request, [port1]);
    expect(relay.posted).toHaveBeenCalledExactlyOnceWith(request, TOOL, [port1]);
  });

  it("要求は、MessagePort を添えて親へ送る", () => {
    const relay = setup();
    relay.open();
    const { port1 } = new MessageChannel();
    relay.fromWorker({ type: "preview:request" }, [port1]);
    relay.fromWorker({ type: "other" });
    expect(relay.posted).toHaveBeenCalledExactlyOnceWith({ type: "preview:request" }, TOOL, [
      port1,
    ]);
  });
});

/** state を変えて statechange を起こせる Service Worker の代わり。 */
function worker(state: string) {
  const target = Object.assign(new EventTarget(), { state });
  const change = (next: string) => {
    target.state = next;
    target.dispatchEvent(new Event("statechange"));
  };
  return { target, change };
}

const registration = (parts: Partial<Registration>): Registration => ({
  installing: null,
  waiting: null,
  active: null,
  ...parts,
});

describe("waitForActivation", () => {
  it("有効な Service Worker があれば、すぐに解決する", async () => {
    await expect(
      waitForActivation(registration({ active: worker("activated").target })),
    ).resolves.toBeUndefined();
  });

  it.each(["installing", "waiting"] as const)(
    "%s の statechange で activated を待つ",
    async (key) => {
      const pending = worker("installing");
      const done = vi.fn<() => void>();
      const waiting = waitForActivation(registration({ [key]: pending.target })).then(done);
      pending.change("installed");
      await Promise.resolve();
      expect(done).not.toHaveBeenCalled();
      pending.change("activated");
      await waiting;
      expect(done).toHaveBeenCalled();
    },
  );

  it("redundant と、Service Worker が無いときは失敗にする", async () => {
    const pending = worker("installing");
    const waiting = waitForActivation(registration({ installing: pending.target }));
    pending.change("redundant");
    await expect(waiting).rejects.toThrow("有効にできない");
    await expect(waitForActivation(registration({}))).rejects.toThrow("無い");
  });
});
