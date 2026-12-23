import { assert, describe, expect, it, vi } from "vitest";

import { bytes } from "../test/fake-vm";
import { acceptKey, encodeFrame, openWebSocket, readFrame } from "./websocket";

/** サーバーの側を、テストが操作する TCP の接続。 */
function createSocket() {
  let server!: ReadableStreamDefaultController<Uint8Array>;
  const sent: Uint8Array[] = [];
  const close = vi.fn<() => Promise<void>>().mockResolvedValue();
  const socket = {
    readable: new ReadableStream<Uint8Array>({
      start: (controller) => void (server = controller),
    }),
    writable: new WritableStream<Uint8Array>({ write: (chunk) => void sent.push(chunk) }),
    close,
  };
  return {
    socket,
    sent,
    close,
    receive: (chunk: Uint8Array | string) =>
      server.enqueue(typeof chunk === "string" ? bytes(chunk) : chunk),
    end: () => server.close(),
  };
}

function open(protocols: readonly string[] = []) {
  const connection = createSocket();
  const events = {
    onOpen: vi.fn<(protocol: string) => void>(),
    onMessage: vi.fn<(data: string | ArrayBuffer) => void>(),
    onClose: vi.fn<(code: number, reason: string) => void>(),
  };
  const socket = openWebSocket(
    connection.socket,
    { host: "localhost:5173", path: "/hmr?token=a", protocols },
    events,
  );
  return { ...connection, client: socket, events };
}

/** サーバーのフレーム。マスクしない。 */
const frame = (first: number, payload: Uint8Array | string) => {
  const body = typeof payload === "string" ? bytes(payload) : payload;
  return Uint8Array.of(first, body.length, ...body);
};

const response = (accept: string) =>
  `HTTP/1.1 101 Switching Protocols\r\nSec-WebSocket-Protocol: vite-hmr\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`;

/** 送られた要求の鍵に合う、101 の応答。 */
async function handshake({ sent }: { sent: Uint8Array[] }) {
  await vi.waitFor(() => expect(sent.length).toBeGreaterThan(0));
  const key = /Sec-WebSocket-Key: (\S+)/.exec(new TextDecoder().decode(sent[0]))?.[1] ?? "";
  return response(await acceptKey(key));
}

/** クライアントのフレームの、マスクを外した中身。 */
const unmask = (sent: Uint8Array) => {
  const mask = sent.subarray(2, 6);
  return sent.subarray(6).map((byte, index) => byte ^ (mask[index % 4] ?? 0));
};

describe("ハンドシェイク", () => {
  it("パス、ホスト、鍵、サブプロトコルを送り、101 で開く", async () => {
    const context = open(["vite-hmr", "vite-ping"]);
    await vi.waitFor(() => expect(context.sent).toHaveLength(1));
    const request = new TextDecoder().decode(context.sent[0]);
    expect(request.startsWith("GET /hmr?token=a HTTP/1.1\r\nHost: localhost:5173\r\n")).toBe(true);
    expect(request).toContain("Sec-WebSocket-Version: 13\r\n");
    expect(request).toMatch(/Sec-WebSocket-Key: [A-Za-z0-9+/]{22}==\r\n/);
    expect(request).toContain("Sec-WebSocket-Protocol: vite-hmr, vite-ping\r\n");
    const accept = await handshake(context);
    context.receive(accept.slice(0, 20));
    context.receive(accept.slice(20));
    await vi.waitFor(() => expect(context.events.onOpen).toHaveBeenCalledWith("vite-hmr"));
  });

  it("101 でない応答は、1006 で閉じる", async () => {
    const context = open();
    context.receive("HTTP/1.1 200 OK\r\n\r\n");
    await vi.waitFor(() => expect(context.events.onClose).toHaveBeenCalledWith(1006, ""));
    expect(context.events.onOpen).not.toHaveBeenCalled();
    expect(context.close).toHaveBeenCalled();
  });

  it("RFC 6455 の例の鍵から、例の値を作る", async () => {
    expect(await acceptKey("dGhlIHNhbXBsZSBub25jZQ==")).toBe("s3pPLMBiTxaQ9kYGzzhZRbK+xOo=");
  });

  it.each([response("wrong"), "HTTP/1.1 101 Switching Protocols\r\n\r\n"])(
    "Sec-WebSocket-Accept が合わない応答は、1006 で閉じる: %j",
    async (head) => {
      const context = open();
      context.receive(head);
      await vi.waitFor(() => expect(context.events.onClose).toHaveBeenCalledWith(1006, ""));
      expect(context.events.onOpen).not.toHaveBeenCalled();
    },
  );

  it.each([
    { path: "/a HTTP/1.1\r\nX-Injected: 1", protocols: [] },
    { path: "/", protocols: ["a\nX-Injected: 1"] },
  ])("改行のある値は、何も送らずに接続を閉じて拒否する: %o", ({ path, protocols }) => {
    const { socket, sent, close } = createSocket();
    const events = { onOpen: vi.fn(), onMessage: vi.fn(), onClose: vi.fn() };
    expect(() => openWebSocket(socket, { host: "h", path, protocols }, events)).toThrow("改行");
    expect(close).toHaveBeenCalled();
    expect(sent).toStrictEqual([]);
  });

  it("接続が切れたときは、1006 で閉じる", async () => {
    const context = open();
    context.end();
    await vi.waitFor(() => expect(context.events.onClose).toHaveBeenCalledWith(1006, ""));
  });
});

describe("フレーム", () => {
  it("分割した text と、binary を組み立てて渡し、ping に pong を返す", async () => {
    const context = open();
    context.receive(await handshake(context));
    const text = bytes("あい");
    context.receive(frame(0x01, text.slice(0, 2)));
    context.receive(frame(0x80, text.slice(2)));
    context.receive(frame(0x89, "p"));
    context.receive(frame(0x8a, ""));
    context.receive(frame(0x82, Uint8Array.of(1, 2)));
    await vi.waitFor(() => expect(context.events.onMessage).toHaveBeenCalledTimes(2));
    expect(context.events.onMessage.mock.calls[0]?.[0]).toBe("あい");
    const binary: unknown = context.events.onMessage.mock.calls[1]?.[0];
    assert(binary instanceof ArrayBuffer);
    expect(new Uint8Array(binary)).toStrictEqual(Uint8Array.of(1, 2));
    await vi.waitFor(() => expect(context.sent).toHaveLength(2));
    const pong = context.sent[1] ?? new Uint8Array();
    expect([pong[0], ...unmask(pong)]).toStrictEqual([0x8a, ...bytes("p")]);
  });

  it.each([
    [Uint8Array.of(0x03, 0xe8, 0x6f, 0x6b), 1000, "ok"],
    [new Uint8Array(), 1005, ""],
  ])("サーバーの close は、コードと理由を渡す", async (payload, code, reason) => {
    const context = open();
    context.receive(await handshake(context));
    context.receive(frame(0x88, payload));
    await vi.waitFor(() => expect(context.events.onClose).toHaveBeenCalledWith(code, reason));
  });

  it("close の後のフレームは、渡さない", async () => {
    const context = open();
    context.receive(await handshake(context));
    context.receive(Uint8Array.of(...frame(0x88, ""), ...frame(0x81, "a")));
    await vi.waitFor(() => expect(context.events.onClose).toHaveBeenCalledWith(1005, ""));
    expect(context.events.onMessage).not.toHaveBeenCalled();
  });

  it("send と close を、マスクしたフレームで送り、close は 1 回だけ知らせる", async () => {
    const context = open();
    context.client.send("hi");
    context.client.send(Uint8Array.of(9).buffer);
    context.client.close(1001, "bye");
    context.client.close(1001, "bye");
    await vi.waitFor(() => expect(context.sent).toHaveLength(5));
    expect(context.sent.slice(1, 4).map((sent) => sent[0])).toStrictEqual([0x81, 0x82, 0x88]);
    expect(Array.from(unmask(context.sent[3] ?? new Uint8Array()))).toStrictEqual([
      0x03,
      0xe9,
      ...bytes("bye"),
    ]);
    expect(context.events.onClose).toHaveBeenCalledTimes(1);
  });

  it.each([126, 65_535, 65_536])("長さ %i の拡張した形を読み書きする", (length) => {
    const sent = encodeFrame(2, new Uint8Array(length));
    const header = length <= 65_535 ? 4 : 10;
    expect(sent).toHaveLength(header + 4 + length);
    const received = Uint8Array.of(
      ...sent.subarray(0, 1),
      (sent[1] ?? 0) & 0x7f,
      ...sent.subarray(2, header),
    );
    const whole = new Uint8Array(header + length);
    whole.set(received);
    expect(readFrame(whole)?.payload).toHaveLength(length);
    expect(readFrame(whole.subarray(0, header - 1))).toBeUndefined();
  });
});
