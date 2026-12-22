import { assert, describe, expect, it, vi } from "vitest";

import { fakeOf } from "../test/fake-of";
import { bytes, createFakeVm } from "../test/fake-vm";
import { createPreviewRelay, injectScript } from "./preview";
import type { Vm } from "./vm";
import { acceptKey } from "./websocket";

const origin = "https://preview.example";

function setup(vm: Partial<Vm> = {}) {
  const target = new EventTarget();
  const frame = fakeOf<Window>({});
  const relay = createPreviewRelay({
    vm: { ...createFakeVm().vm, ...vm },
    previewOrigin: origin,
    consoleScript: "record()",
    target,
  });
  const detach = relay.attachPreview(5173, frame);
  const received: [unknown, number][] = [];
  relay.subscribe((message, port) => received.push([message, port]));
  /** 中継のページの窓から届いたメッセージ。 */
  const send = (
    data: unknown,
    options: { origin?: string; source?: unknown; port?: MessagePort } = {},
  ) => {
    const event = new MessageEvent("message", {
      data,
      origin: options.origin ?? origin,
      ports: options.port ? [options.port] : [],
    });
    Object.defineProperty(event, "source", { value: options.source ?? frame });
    target.dispatchEvent(event);
  };
  /** 返事を受ける口を付けて送り、最初の返事を返す。 */
  const respondTo = (data: object) => {
    const { port1, port2 } = new MessageChannel();
    const reply = new Promise<unknown>((resolve) => {
      port1.addEventListener("message", ({ data: message }) => resolve(message), { once: true });
      port1.start();
    });
    send(data, { port: port2 });
    return reply;
  };
  return { relay, send, respondTo, detach, received };
}

const request = { type: "preview:request", path: "/", method: "GET", headers: [] };

const decode = (body: unknown) => {
  assert(body instanceof ArrayBuffer);
  return new TextDecoder().decode(body);
};

const bodyOf = (reply: unknown) => {
  assert(typeof reply === "object" && reply !== null && "body" in reply);
  return reply.body;
};

describe("メッセージの送り元", () => {
  it("窓と origin の両方が一致するメッセージだけを渡す", () => {
    const context = setup();
    context.send({ type: "console" });
    context.send({ type: "console" }, { origin: "https://other.example" });
    context.send({ type: "console" }, { source: {} });
    context.send("text");
    context.detach();
    context.send({ type: "console" });
    expect(context.received).toStrictEqual([[{ type: "console" }, 5173]]);
  });

  it("dispose の後は受けない", () => {
    const context = setup();
    context.relay.dispose();
    context.send({ type: "console" });
    expect(context.received).toStrictEqual([]);
  });
});

describe("preview:request", () => {
  it("HTML の応答にスクリプトを入れ、長さと圧縮のヘッダを除く", async () => {
    const fetch = vi.fn<Vm["fetch"]>().mockResolvedValue(
      new Response("<head></head>", {
        headers: { "content-type": "text/html", "content-length": "13", "x-a": "1" },
      }),
    );
    const reply = await setup({ fetch }).respondTo({ ...request, navigate: true });
    expect(fetch).toHaveBeenCalledWith(
      "http://127.0.0.1:5173/",
      expect.objectContaining({ method: "GET", redirect: "manual" }),
    );
    expect(reply).toMatchObject({
      status: 200,
      headers: [
        ["content-type", "text/html"],
        ["x-a", "1"],
      ],
    });
    expect(decode(bodyOf(reply))).toBe("<head><script>record()</script></head>");
  });

  it.each([
    [{}, "text/html"],
    [{ navigate: false }, "text/html"],
    [{ navigate: true }, "text/html; charset=shift_jis"],
  ])("画面の遷移の UTF-8 の HTML でなければ、書き換えない: %o %s", async (extra, type) => {
    const html = "<head></head>";
    const fetch = async () => new Response(html, { headers: { "content-type": type } });
    const reply = await setup({ fetch }).respondTo({ ...request, ...extra });
    expect(decode(bodyOf(reply))).toBe(html);
  });

  it.each([
    [new Response(bytes("js")), "js"],
    [new Response(null, { status: 204 }), null],
  ])("HTML でない応答は、そのまま返す", async (response, expected) => {
    const reply = await setup({ fetch: async () => response }).respondTo({
      ...request,
      body: bytes("q").buffer,
      method: "POST",
    });
    const body = bodyOf(reply);
    expect(body && decode(body)).toBe(expected);
  });

  it.each([
    [{ ...request, path: "http://example.com" }, "path"],
    [{ ...request, method: 1 }, "method"],
    [{ ...request, headers: [["a"]] }, "headers"],
  ])("形の違う要求は、要求を出さずに error を返す: %o", async (data, name) => {
    const fetch = vi.fn<Vm["fetch"]>();
    expect(await setup({ fetch }).respondTo(data)).toStrictEqual({
      error: `Error: ${name} の形が違う`,
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("スクリプトの差し込み", () => {
  it.each([
    ["<head><title></title>", "<head>|<title></title>"],
    ['<head lang="ja">x', '<head lang="ja">|x'],
    ["<p>", "|<p>"],
    ["<header></header>", "|<header></header>"],
    ["<!doctype html><p>", "<!doctype html>|<p>"],
    ["<!-- <head> --><html><head></head>", "<!-- <head> --><html><head>|</head>"],
    ["<!-- <!doctype html> --><p>", "|<!-- <!doctype html> --><p>"],
  ])("スクリプトを入れる位置: %s", (html, expected) => {
    expect(injectScript(html, "a")).toBe(expected.replace("|", "<script>a</script>"));
  });
});

describe("preview:ws-open", () => {
  it("ポートへつなぎ、開いたことと受けた内容を返し、送信と切断を渡す", async () => {
    let server!: ReadableStreamDefaultController<Uint8Array>;
    const sent: Uint8Array[] = [];
    const connect = vi.fn<Vm["connect"]>().mockResolvedValue({
      readable: new ReadableStream<Uint8Array>({
        start: (controller) => void (server = controller),
      }),
      writable: new WritableStream<Uint8Array>({ write: (chunk) => void sent.push(chunk) }),
      close: async () => undefined,
    });
    const context = setup({ connect });
    const { port1, port2 } = new MessageChannel();
    const messages: unknown[] = [];
    port1.addEventListener("message", ({ data }) => messages.push(data));
    port1.start();
    context.send(
      { type: "preview:ws-open", path: "/hmr", protocols: ["vite-hmr", 1] },
      { port: port2 },
    );
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(connect).toHaveBeenCalledWith(5173);
    expect(decode(sent[0]?.buffer)).toContain("Sec-WebSocket-Protocol: vite-hmr\r\n");
    const key = /Sec-WebSocket-Key: (\S+)/.exec(decode(sent[0]?.buffer))?.[1] ?? "";
    server.enqueue(
      bytes(`HTTP/1.1 101 OK\r\nSec-WebSocket-Accept: ${await acceptKey(key)}\r\n\r\n`),
    );
    server.enqueue(Uint8Array.of(0x81, 1, 0x61));
    await vi.waitFor(() => expect(messages).toHaveLength(2));
    port1.postMessage({ type: "send", data: "x" });
    port1.postMessage({ type: "send", data: 1 });
    port1.postMessage("ignored");
    port1.postMessage({ type: "close" });
    await vi.waitFor(() => expect(messages).toHaveLength(3));
    expect(messages).toStrictEqual([
      { type: "open", protocol: "" },
      { type: "message", data: "a" },
      { type: "close", code: 1000, reason: "" },
    ]);
    expect(sent.map((chunk) => chunk[0]).slice(1)).toStrictEqual([0x81, 0x88]);
    port1.close();
  });

  it("つなげないときは、1006 で閉じる", async () => {
    const context = setup({
      connect: async () => {
        throw new Error("refused");
      },
    });
    expect(await context.respondTo({ type: "preview:ws-open" })).toStrictEqual({
      type: "close",
      code: 1006,
      reason: "",
    });
  });

  it.each([
    [
      "vm.connect が失敗した",
      {
        connect: async () => {
          throw new Error("refused");
        },
      },
      {},
    ],
    ["path に改行がある", {}, { path: "/\r\n" }],
  ])("%s 接続は、窓の接続の集合に残さない", async (_, vm, extra) => {
    const add = vi.spyOn(Set.prototype, "add");
    await setup(vm).respondTo({ type: "preview:ws-open", ...extra });
    const at = add.mock.calls.findIndex(
      ([value]) => typeof value === "object" && value !== null && "loads" in value,
    );
    const connections: unknown = add.mock.contexts[at];
    add.mockRestore();
    assert(connections instanceof Set);
    expect(connections.size).toBe(0);
  });
});

describe("WebSocket の接続を閉じる", () => {
  /** つないだ TCP の接続の close を数える。 */
  function setupSockets() {
    const closes: ReturnType<typeof vi.fn<() => Promise<void>>>[] = [];
    const connect = vi.fn<Vm["connect"]>(async () => {
      const close = vi.fn<() => Promise<void>>().mockResolvedValue();
      closes.push(close);
      return {
        readable: new ReadableStream<Uint8Array>(),
        writable: new WritableStream<Uint8Array>(),
        close,
      };
    });
    const context = setup({ connect });
    const openSocket = async () => {
      const count = closes.length;
      const reply = context.respondTo({ type: "preview:ws-open" });
      await vi.waitFor(() => expect(closes).toHaveLength(count + 1));
      return reply;
    };
    const closed = () => closes.map((close) => close.mock.calls.length > 0);
    return { ...context, openSocket, closed };
  }

  it("preview:loaded では、前の preview:loaded より前に開いた接続だけを閉じる", async () => {
    const context = setupSockets();
    const first = context.openSocket();
    await vi.waitFor(() => expect(context.closed()).toStrictEqual([false]));
    context.send({ type: "preview:loaded" });
    expect(context.closed()).toStrictEqual([false]);
    void context.openSocket();
    await vi.waitFor(() => expect(context.closed()).toStrictEqual([false, false]));
    context.send({ type: "preview:loaded" });
    expect(await first).toStrictEqual({ type: "close", code: 1001, reason: "" });
    expect(context.closed()).toStrictEqual([true, false]);
    expect(context.received.map(([data]) => data)).toStrictEqual([
      { type: "preview:loaded" },
      { type: "preview:loaded" },
    ]);
  });

  it.each(["detach", "dispose"] as const)("%s で、開いている接続を閉じる", async (how) => {
    const context = setupSockets();
    void context.openSocket();
    await vi.waitFor(() => expect(context.closed()).toStrictEqual([false]));
    if (how === "detach") context.detach();
    else context.relay.dispose();
    expect(context.closed()).toStrictEqual([true]);
  });

  it("つないでいる間に解除した接続は、つながった後に閉じる", async () => {
    let connected!: () => void;
    const close = vi.fn<() => Promise<void>>().mockResolvedValue();
    const write = vi.fn<() => void>();
    const context = setup({
      connect: () =>
        new Promise((resolve) => {
          connected = () =>
            resolve({
              readable: new ReadableStream<Uint8Array>(),
              writable: new WritableStream<Uint8Array>({ write }),
              close,
            });
        }),
    });
    void context.respondTo({ type: "preview:ws-open" });
    await vi.waitFor(() => expect(connected).toBeDefined());
    context.detach();
    connected();
    await vi.waitFor(() => expect(close).toHaveBeenCalled());
    expect(write).not.toHaveBeenCalled();
  });
});
