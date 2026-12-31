import { assert, describe, expect, it, vi } from "vitest";

import { createFakeGuest, type FakeReply } from "../test/fake-guest";
import { bytes, createFakeVm } from "../test/fake-vm";
import { createPreviewRelay, injectScript } from "./preview";
import type { Vm } from "./vm";
import { acceptKey } from "./websocket";

const origin = "https://preview.example";

function setup(vm: Partial<Vm> = {}, target = new EventTarget()) {
  const frame = new MessageChannel().port1;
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
  return { relay, send, respondTo, detach, received, frame, target };
}

/** 応答を決めたゲストにつないだ中継。 */
function setupGuest(reply: (request: string) => FakeReply) {
  const guest = createFakeGuest(reply);
  return { ...setup({ connect: guest.connect }), guest };
}

/** 状態行とヘッダと本文の応答。 */
const answer = (headers: string[] = [], body = "", status = "200 OK") => ({
  chunks: [
    `HTTP/1.1 ${status}\r\n${[...headers, `Content-Length: ${body.length}`].join("\r\n")}\r\n\r\n${body}`,
  ],
});

const headersOf = (reply: unknown) => {
  assert(typeof reply === "object" && reply !== null && "headers" in reply);
  return reply.headers;
};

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
    const context = setupGuest(() =>
      answer(["content-type: text/html", "content-encoding: identity", "x-a: 1"], "<head></head>"),
    );
    const reply = await context.respondTo({ ...request, navigate: true });
    expect(context.guest.connections[0]?.port).toBe(5173);
    expect(context.guest.sent()).toMatch(/^GET \/ HTTP\/1\.1\r\nHost: 127\.0\.0\.1:5173\r\n/);
    expect(reply).toMatchObject({
      status: 200,
      statusText: "OK",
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
    [{ navigate: true }, "text/plain"],
  ])("画面の遷移の UTF-8 の HTML でなければ、書き換えない: %o %s", async (extra, type) => {
    const html = "<head></head>";
    const context = setupGuest(() => answer([`content-type: ${type}`], html));
    expect(decode(bodyOf(await context.respondTo({ ...request, ...extra })))).toBe(html);
  });

  it.each([
    [answer([], "js"), "js"],
    [answer([], "", "204 No Content"), null],
    [answer(["content-encoding: gzip"]), ""],
  ])("HTML でない応答は、そのまま返す: %o", async (response, expected) => {
    const context = setupGuest(() => response);
    const body = bodyOf(
      await context.respondTo({ ...request, method: "POST", body: bytes("q").buffer }),
    );
    expect(body && decode(body)).toBe(expected);
    expect(context.guest.sent().endsWith("\r\n\r\nq")).toBe(true);
  });

  it.each([
    [{ ...request, path: "http://example.com" }, "path"],
    [{ ...request, method: 1 }, "method"],
    [{ ...request, headers: [["a"]] }, "headers"],
    [{ ...request, path: "/\r\nX: 1" }, "path"],
  ])("形の違う要求は、要求を出さずに error を返す: %o", async (data, name) => {
    const context = setupGuest(() => answer());
    expect(await context.respondTo(data)).toStrictEqual({ error: `Error: ${name} の形が違う` });
    expect(context.guest.connections).toHaveLength(0);
  });

  it("応答の失敗の文に、ヘッダの値を含めない", async () => {
    const context = setupGuest(() => ({
      chunks: ["HTTP/1.1 200 OK\r\nSet-Cookie : secret=1\r\n\r\n"],
    }));
    expect(await context.respondTo(request)).toStrictEqual({
      error: "Error: ゲストの応答を受け取れない",
    });
  });
});

describe("Cookie", () => {
  const cookieOf = (sent: string) => /\r\nCookie: ([^\r]*)/.exec(sent)?.[1];

  /** 認可コードフローの 2 つのサーバーの応答。 */
  const flow = (head: string): FakeReply => {
    const line = head.split("\r\n")[0] ?? "";
    if (line.startsWith("GET /login")) {
      return answer(
        ["Set-Cookie: state=abc; Path=/; HttpOnly; Secure", "Location: https://a.example/x"],
        "",
        "302 Found",
      );
    }
    if (line.startsWith("GET /callback")) {
      return answer(
        [
          "Set-Cookie: session=s; Path=/; Secure",
          "Set-Cookie: state=; Max-Age=0; Path=/",
          "Location: /",
        ],
        "",
        "302 Found",
      );
    }
    return answer();
  };

  it("8 件のやり取りの Cookie が、ポートの間で共有した順になる", async () => {
    const context = setupGuest(flow);
    const auth = new MessageChannel().port1;
    context.relay.attachPreview(4000, auth);
    const steps: [number, string, string][] = [
      [3000, "GET", "/"],
      [4000, "GET", "/"],
      [3000, "GET", "/login"],
      [4000, "GET", "/authorize?state=abc"],
      [4000, "POST", "/authorize"],
      [3000, "GET", "/callback?code=1"],
      [3000, "GET", "/"],
    ];
    const replies: unknown[] = [];
    for (const [port, method, path] of steps) {
      const source = new MessageChannel().port1;
      context.relay.attachPreview(port, source);
      const { port1, port2 } = new MessageChannel();
      const reply = new Promise((resolve) => {
        port1.addEventListener("message", ({ data }) => resolve(data), { once: true });
        port1.start();
      });
      context.send({ ...request, method, path }, { port: port2, source });
      replies.push(await reply);
    }
    expect(
      context.guest.connections.map((_, index) => cookieOf(context.guest.sent(index))),
    ).toStrictEqual([
      undefined,
      undefined,
      undefined,
      "state=abc",
      "state=abc",
      "state=abc",
      "session=s",
    ]);
    for (const reply of replies) {
      expect(JSON.stringify(headersOf(reply))).not.toContain("set-cookie");
    }
    expect(headersOf(replies[5])).toStrictEqual([["location", "/__uk/3000/"]]);
  });

  it("Set-Cookie は HttpOnly が無くても返事に入れず、受けた cookie はゲストに送らない", async () => {
    const context = setupGuest(() => answer(["Set-Cookie: a=1", "Set-Cookie2: b=2"]));
    const data = { ...request, headers: [["cookie", "stolen=1"]] };
    expect(headersOf(await context.respondTo(data))).toStrictEqual([]);
    await context.respondTo(data);
    expect(cookieOf(context.guest.sent(1))).toBe("a=1");
    expect(context.guest.sent(1)).not.toContain("stolen");
  });

  it("パスは、解決した後のパスと比べる", async () => {
    const context = setupGuest(() => answer(["Set-Cookie: a=1; Path=/x"]));
    await context.respondTo(request);
    await context.respondTo({ ...request, path: "/x/../y" });
    await context.respondTo({ ...request, path: "/y/%2e%2e/x" });
    expect(cookieOf(context.guest.sent(1))).toBeUndefined();
    expect(cookieOf(context.guest.sent(2))).toBe("a=1");
  });

  it.each([301, 302, 303, 307, 308, 201, 200])(
    "Location は 3xx の 5 つだけ書き換える: %i",
    async (status) => {
      const context = setupGuest(() => answer(["Location: /next"], "", `${status} X`));
      const expected = status === 201 || status === 200 ? "/next" : "/__uk/5173/next";
      expect(headersOf(await context.respondTo(request))).toStrictEqual([["location", expected]]);
    },
  );
});

describe("圧縮された応答", () => {
  const compressed = async (text: string | Uint8Array<ArrayBuffer>, format: CompressionFormat) =>
    new Uint8Array(
      await new Response(
        new Blob([text]).stream().pipeThrough(new CompressionStream(format)),
      ).arrayBuffer(),
    );
  const encoded = (coding: string, body: Uint8Array) => ({
    chunks: [
      `HTTP/1.1 200 OK\r\ncontent-type: text/html\r\ncontent-encoding: ${coding}\r\nContent-Length: ${body.length}\r\n\r\n`,
      body,
    ],
  });

  it.each([
    ["gzip", "gzip"],
    ["X-Gzip", "gzip"],
    ["deflate", "deflate"],
  ] as const)("%s は展開してから、スクリプトを入れる", async (coding, format) => {
    const body = await compressed("<head></head>", format);
    const context = setupGuest(() => encoded(coding, body));
    const reply = await context.respondTo({ ...request, navigate: true });
    expect(decode(bodyOf(reply))).toBe("<head><script>record()</script></head>");
    expect(headersOf(reply)).toStrictEqual([["content-type", "text/html"]]);
  });

  it.each([
    ["br", "対応していない Content-Encoding"],
    ["gzip, gzip", "対応していない Content-Encoding"],
    ["gzip", "圧縮された応答を展開できない"],
  ])("%s を展開できないときは error にする: %s", async (coding, message) => {
    const context = setupGuest(() => encoded(coding, bytes("plain")));
    expect(await context.respondTo(request)).toStrictEqual({ error: `Error: ${message}` });
  });

  const LIMIT = 64 * 1024 * 1024;

  it.each([
    [LIMIT, false],
    [LIMIT + 1, true],
  ])("展開した後の大きさ %i が上限を超えるか: %s", async (size, over) => {
    const body = await compressed(new Uint8Array(size), "gzip");
    const context = setupGuest(() => encoded("gzip", body));
    const reply = await context.respondTo(request);
    if (over) expect(reply).toStrictEqual({ error: "Error: 応答が大きすぎる" });
    else expect(bodyOf(reply)).toHaveProperty("byteLength", size);
  });

  it("圧縮していない本文も、上限を超えると error にする", async () => {
    const context = setupGuest(() => ({
      chunks: ["HTTP/1.1 200 OK\r\n\r\n", new Uint8Array(LIMIT), "x"],
    }));
    expect(await context.respondTo(request)).toStrictEqual({ error: "Error: 応答が大きすぎる" });
  });
});

describe("要求の中断", () => {
  const endless = () => ({
    chunks: ["HTTP/1.1 200 OK\r\nSet-Cookie: a=1\r\n\r\n"],
    end: "open" as const,
  });

  it("30 秒で返事をせずに、接続を閉じる", async () => {
    vi.useFakeTimers();
    const context = setupGuest(endless);
    const posted = vi.fn<() => void>();
    const { port1, port2 } = new MessageChannel();
    port1.addEventListener("message", posted);
    port1.start();
    context.send(request, { port: port2 });
    await vi.advanceTimersByTimeAsync(29_999);
    expect(context.guest.connections[0]?.cancelled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    vi.useRealTimers();
    await vi.waitFor(() => expect(context.guest.connections[0]?.cancelled).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(posted).not.toHaveBeenCalled();
    port1.close();
  });

  it("detach は、その窓の要求だけを中断する", async () => {
    const context = setupGuest(endless);
    const other = new MessageChannel().port1;
    context.relay.attachPreview(4000, other);
    const reply = context.respondTo(request);
    context.send(request, { port: new MessageChannel().port2, source: other });
    await vi.waitFor(() => expect(context.guest.connections).toHaveLength(2));
    await vi.waitFor(() => expect(context.guest.sent(1)).not.toBe(""));
    context.detach();
    expect(await reply).toStrictEqual({ error: "Error: 要求を中断した" });
    expect(context.guest.connections.map(({ cancelled }) => cancelled)).toStrictEqual([
      true,
      false,
    ]);
    context.relay.dispose();
  });

  it("dispose は進行中の要求を中断し、Cookie を消す", async () => {
    const guest = createFakeGuest((head) =>
      head.startsWith("GET /endless") ? endless() : answer(["Set-Cookie: b=2"]),
    );
    // constraint: 保管は外から読めないので、受け口が外れない target で、破棄の後の要求を見る(出典: https://dom.spec.whatwg.org/#interface-eventtarget)
    const target = Object.assign(new EventTarget(), { removeEventListener: () => undefined });
    const context = setup({ connect: guest.connect }, target);
    await context.respondTo(request);
    const reply = context.respondTo({ ...request, path: "/endless" });
    await vi.waitFor(() => expect(guest.sent(1)).not.toBe(""));
    expect(guest.sent(1)).toContain("Cookie: b=2");
    context.relay.dispose();
    expect(await reply).toStrictEqual({ error: "Error: 要求を中断した" });
    expect(guest.connections[1]?.cancelled).toBe(true);
    context.relay.attachPreview(5173, context.frame);
    await context.respondTo(request);
    expect(guest.sent(2)).not.toContain("Cookie:");
  });

  it("破棄の後に届いた応答の Set-Cookie は保管しない", async () => {
    const guest = createFakeGuest(() => answer(["Set-Cookie: late=1"]));
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const arrived = vi.fn<() => void>();
    const { fetchOver } = createFakeVm().vm;
    const held: Vm["fetchOver"] = async (connect, url, init) => {
      const response = await fetchOver(connect, url, { ...init, signal: null });
      arrived();
      await gate;
      return response;
    };
    const target = Object.assign(new EventTarget(), { removeEventListener: () => undefined });
    const context = setup({ connect: guest.connect, fetchOver: held }, target);
    const reply = context.respondTo(request);
    await vi.waitFor(() => expect(arrived).toHaveBeenCalled());
    context.relay.dispose();
    release();
    expect(await reply).toStrictEqual({ error: "Error: 要求を中断した" });
    context.relay.attachPreview(5173, context.frame);
    await context.respondTo(request);
    expect(guest.sent(1)).not.toContain("Cookie:");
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

describe("画面の遷移の失敗", () => {
  const pageRequest = { ...request, navigate: true };
  /** 失敗の受け口を付けて窓を登録し直した中継。 */
  const watched = (context: ReturnType<typeof setup>) => {
    const onLoadFailed = vi.fn<() => void>();
    context.relay.attachPreview(5173, context.frame, onLoadFailed);
    const load = () => context.send({ type: "preview:loaded" });
    return { ...context, onLoadFailed, load };
  };
  const refused = () => setup({ connect: () => Promise.reject(new Error("refused")) });

  it.each([
    ["接続の失敗", refused],
    [
      "本文の途中の切断",
      () =>
        setupGuest(() => ({
          chunks: ["HTTP/1.1 200 OK\r\nContent-Length: 10\r\n\r\nab"],
          end: "reset",
        })),
    ],
  ])("%s の後の読み込みは、失敗を伝える", async (_, create) => {
    const context = watched(create());
    await context.respondTo(pageRequest);
    context.load();
    expect(context.onLoadFailed).toHaveBeenCalledOnce();
  });

  it("期限切れの後の読み込みは、失敗を伝える", async () => {
    vi.useFakeTimers();
    const context = watched(setupGuest(() => ({ chunks: [], end: "open" })));
    context.send(pageRequest, { port: new MessageChannel().port2 });
    await vi.advanceTimersByTimeAsync(30_000);
    vi.useRealTimers();
    await new Promise((resolve) => setTimeout(resolve, 20));
    context.load();
    expect(context.onLoadFailed).toHaveBeenCalledOnce();
  });

  it("返事の前の読み込みは、失敗を伝える", () => {
    const context = watched(setupGuest(() => ({ chunks: [], end: "open" })));
    context.send(pageRequest, { port: new MessageChannel().port2 });
    context.load();
    expect(context.onLoadFailed).toHaveBeenCalledOnce();
    context.relay.dispose();
  });

  it.each(["200 OK", "404 Not Found", "500 Internal Server Error"])(
    "サーバーが返した %s は、失敗にしない",
    async (status) => {
      const context = watched(setupGuest(() => answer([], "", status)));
      await context.respondTo(pageRequest);
      context.load();
      expect(context.onLoadFailed).not.toHaveBeenCalled();
    },
  );

  /** 1 回目は first を返し、2 回目からは接続に失敗する。 */
  const failingAfter = (first: FakeReply) => {
    const guest = createFakeGuest(() => first);
    let count = 0;
    return watched(
      setup({
        connect: (port) =>
          count++ === 0 ? guest.connect(port) : Promise.reject(new Error("refused")),
      }),
    );
  };

  it("ページを返した後の、ページの中の iframe の失敗は、失敗にしない", async () => {
    const context = failingAfter(answer());
    await context.respondTo(pageRequest);
    await context.respondTo(pageRequest);
    context.load();
    expect(context.onLoadFailed).not.toHaveBeenCalled();
  });

  it("転送の後の失敗は、失敗を伝える", async () => {
    const context = failingAfter(answer(["Location: /next"], "", "302 Found"));
    await context.respondTo(pageRequest);
    await context.respondTo(pageRequest);
    context.load();
    expect(context.onLoadFailed).toHaveBeenCalledOnce();
  });

  it("失敗を次の読み込みに持ち越さない", async () => {
    const context = watched(refused());
    await context.respondTo(pageRequest);
    context.load();
    context.load();
    expect(context.onLoadFailed).toHaveBeenCalledOnce();
  });
});
