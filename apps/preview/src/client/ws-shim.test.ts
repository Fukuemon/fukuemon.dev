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
  const socket: RelayedSocket = Reflect.construct(Patched, [
    "wss://preview.example.test/__uk/5173/hmr?token=a",
    protocols,
  ]);
  const fromTool = (data: unknown) => port?.postMessage(data);
  return { Patched, socket, opened, posted, fromTool };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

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
