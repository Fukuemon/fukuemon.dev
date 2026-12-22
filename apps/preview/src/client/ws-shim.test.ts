// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import { guestPath, patchWebSocket, type RelayedSocket, type ShimDeps } from "./ws-shim";

const ORIGIN = "https://preview.example.test";

class NativeSocket {
  static readonly OPEN = 1;
  readonly url: string;
  constructor(url: string) {
    this.url = url;
  }
}

const isRelayedSocket = (value: unknown): value is RelayedSocket =>
  value instanceof EventTarget && "send" in value && "readyState" in value;

function connect(protocols?: string | string[]) {
  let port: MessagePort | undefined;
  const opened: unknown[] = [];
  const posted: unknown[] = [];
  const parent: ShimDeps["parent"] = {
    postMessage: (message: unknown, origin: string, transfer: Transferable[]) => {
      opened.push([message, origin]);
      const [first] = transfer;
      if (!(first instanceof MessagePort)) return;
      port = first;
      port.addEventListener("message", ({ data }: MessageEvent<unknown>) => posted.push(data));
      port.start();
    },
  };
  const Patched = patchWebSocket(NativeSocket, {
    origin: ORIGIN,
    href: `${ORIGIN}/__uk/5173/`,
    parent,
  });
  const socket: unknown = Reflect.construct(Patched, [
    "wss://preview.example.test/__uk/5173/hmr?token=a",
    protocols,
  ]);
  if (!isRelayedSocket(socket)) throw new Error("中継するソケットではない");
  const fromTool = (data: unknown) => port?.postMessage(data);
  return { Patched, socket, opened, posted, fromTool };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

const anything: unknown = expect.anything();

describe("guestPath", () => {
  const page = { origin: ORIGIN, href: `${ORIGIN}/__uk/5173/` };

  it.each([
    ["wss://preview.example.test/?token=a", "/?token=a"],
    ["/__uk/5173/ws", "/ws"],
    ["ws", "/ws"],
  ])("%s はゲストの %s になる", (url, expected) => {
    expect(guestPath(url, page)).toBe(expected);
  });

  it.each(["wss://other.example.test/", "http://["])("%s は差し替えない", (url) => {
    expect(guestPath(url, page)).toBeUndefined();
  });
});

describe("差し替えた WebSocket", () => {
  it("ほかのホストへの接続は元の WebSocket を使い、定数を引き継ぐ", () => {
    const { Patched } = connect();
    const other = new Patched("wss://other.example.test/");
    expect(other).toBeInstanceOf(NativeSocket);
    expect(Patched.OPEN).toBe(1);
  });

  it.each([
    [undefined, []],
    ["vite-hmr", ["vite-hmr"]],
    [
      ["a", "b"],
      ["a", "b"],
    ],
  ])("接続を親に知らせる（%j）", (protocols, expected) => {
    const { opened } = connect(protocols);
    expect(opened).toStrictEqual([
      [{ type: "preview:ws-open", path: "/hmr?token=a", protocols: expected }, ORIGIN],
    ]);
  });

  it("open の後に送受信し、close で閉じる", async () => {
    const { socket, posted, fromTool } = connect();
    const events: string[] = [];
    const received: unknown[] = [];
    socket.onopen = () => events.push("open");
    socket.onmessage = (event) => {
      if (event instanceof MessageEvent) received.push(event.data);
    };
    socket.addEventListener("close", () => events.push("close"));
    socket.onerror = () => events.push("error");
    expect(() => socket.send("early")).toThrow("接続の前");

    fromTool({ type: "open", protocol: "vite-hmr" });
    await settle();
    expect([socket.readyState, socket.protocol]).toStrictEqual([1, "vite-hmr"]);

    socket.send("text");
    socket.send(new Uint8Array([1, 2]));
    socket.send(new ArrayBuffer(1));
    socket.send(new Blob(["b"]));
    fromTool({ type: "message", data: "hello" });
    fromTool({ type: "message", data: new ArrayBuffer(1) });
    fromTool({ type: "message" });
    await settle();
    expect(posted).toHaveLength(4);
    expect(received[0]).toBe("hello");
    expect(received[1]).toBeInstanceOf(Blob);
    expect(received[2]).toBe("");

    socket.binaryType = "arraybuffer";
    fromTool({ type: "message", data: new ArrayBuffer(1) });
    await settle();
    expect(Object.prototype.toString.call(received[3])).toBe("[object ArrayBuffer]");

    socket.close(1000, "bye");
    socket.close();
    socket.send("late");
    await settle();
    expect(posted.at(-1)).toStrictEqual({ type: "close", code: 1000, reason: "bye" });
    expect(posted).toHaveLength(5);

    fromTool({ type: "close", code: 1000, reason: "bye" });
    await settle();
    expect(socket.readyState).toBe(3);
    expect(events).toStrictEqual(["open", "close"]);
  });

  it("code の無い close は、error の後に 1006 で閉じる", async () => {
    const { socket, fromTool } = connect();
    const events: unknown[] = [];
    socket.onerror = () => events.push("error");
    socket.onclose = (event) => events.push(event instanceof CloseEvent && event.code);
    socket.onmessage = vi.fn<() => void>();
    fromTool({ type: "unknown" });
    fromTool({ type: "close" });
    await settle();
    expect(events).toStrictEqual(["error", 1006]);
  });
});

describe("送る順序", () => {
  const open = async () => {
    const connection = connect();
    connection.fromTool({ type: "open", protocol: "" });
    await settle();
    return connection;
  };

  it("Blob の変換を待つ間の send と close も、呼んだ順に送る", async () => {
    const { socket, posted } = await open();
    const view = new Uint8Array([1]);
    socket.send(new Blob(["blob"]));
    socket.send("after-blob");
    socket.send(view);
    socket.send("last");
    view[0] = 2;
    expect(socket.bufferedAmount).toBe(19);
    socket.close(1000);
    await settle();
    expect(posted).toMatchObject([
      { type: "send" },
      { type: "send", data: "after-blob" },
      { type: "send" },
      { type: "send", data: "last" },
      { type: "close", code: 1000 },
    ]);
    const third: unknown = Reflect.get(Object(posted[2]), "data");
    expect(Object.prototype.toString.call(third)).toBe("[object ArrayBuffer]");
    expect(socket.bufferedAmount).toBe(0);
  });

  it("読めない Blob があっても、後の send と close を送る", async () => {
    const { socket, posted } = await open();
    const broken = new Blob(["x"]);
    broken.arrayBuffer = () => Promise.reject(new Error("読めない"));
    socket.send(broken);
    socket.send("next");
    socket.close(1000);
    await settle();
    expect(posted).toMatchObject([{ type: "send", data: "next" }, { type: "close" }]);
    expect(socket.bufferedAmount).toBe(0);
  });

  it("バイナリでない値は文字列にして送り、bufferedAmount を数にする", async () => {
    const { socket, posted, fromTool } = connect();
    await settle();
    fromTool({ type: "open" });
    await settle();
    Reflect.apply(socket.send, undefined, [123]);
    socket.send(new Blob(["ab"]));
    Reflect.apply(socket.send, undefined, [456]);
    expect(socket.bufferedAmount).toBe(5);
    await settle();
    expect(posted).toStrictEqual([
      { type: "send", data: "123" },
      { type: "send", data: anything },
      { type: "send", data: "456" },
    ]);
    expect(socket.bufferedAmount).toBe(0);
  });

  it("閉じ始めた後の send は、送らずに bufferedAmount に足す", async () => {
    const { socket, posted } = await open();
    socket.close(1000);
    socket.send("late");
    await settle();
    expect(posted).toHaveLength(1);
    expect(socket.bufferedAmount).toBe(4);
  });
});

describe("WebSocket との互換", () => {
  it("定数を持ち、instanceof に当たる", async () => {
    const { Patched, socket, fromTool } = connect();
    expect([socket.CONNECTING, socket.OPEN, socket.CLOSING, socket.CLOSED]).toStrictEqual([
      0, 1, 2, 3,
    ]);
    fromTool({ type: "open", protocol: "" });
    await settle();
    expect(socket.readyState).toBe(socket.OPEN);
    expect(socket instanceof Patched).toBe(true);
    expect(new NativeSocket("wss://a.test/") instanceof Patched).toBe(true);
    expect({} instanceof Patched).toBe(false);
  });
});
