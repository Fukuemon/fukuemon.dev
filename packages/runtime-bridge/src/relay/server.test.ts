import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { type Server, type Socket, connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RELAY_PREFIX, type RelayLine, fromBase64, parseRelayLine, toBase64 } from "./protocol";
import { startRelay } from "./server";

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

async function setup() {
  const directory = mkdtempSync(join(tmpdir(), "relay-"));
  const path = join(directory, ".s.PGSQL.5432");
  writeFileSync(path, "stale");
  const input = new PassThrough();
  const lines: RelayLine[] = [];
  const server: Server = await startRelay({
    path,
    input,
    write: (text) => {
      expect(text.startsWith(RELAY_PREFIX) && text.endsWith("\n")).toBe(true);
      const line = parseRelayLine(text.slice(RELAY_PREFIX.length));
      if (line) lines.push(line);
    },
  });
  cleanups.push(() => {
    server.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const open = async () => {
    const socket: Socket = connect(path);
    await new Promise<void>((resolve) => socket.once("connect", () => resolve()));
    const received: number[] = [];
    socket.on("data", (chunk: Buffer) => received.push(...chunk));
    cleanups.push(() => socket.destroy());
    return { socket, received };
  };
  const reply = (line: RelayLine) => input.write(`${JSON.stringify(line)}\n`);
  return { lines, open, reply, input };
}

function startup(): Uint8Array {
  const params = new TextEncoder().encode("user\0postgres\0\0");
  const out = new Uint8Array(8 + params.length);
  new DataView(out.buffer).setInt32(0, out.length);
  new DataView(out.buffer).setInt32(4, 196_608);
  out.set(params, 8);
  return out;
}

function special(code: number, length: number) {
  const out = new Uint8Array(length);
  new DataView(out.buffer).setInt32(0, length);
  new DataView(out.buffer).setInt32(4, code);
  return out;
}

describe("startRelay", () => {
  it("残っていたソケットのファイルを消して待ち受け、ready の行を書く", async () => {
    const { lines } = await setup();
    expect(lines).toStrictEqual([{ ready: true }]);
  });

  it("途中まで届いたメッセージを組み直し、接続の ID を付けた 1 行で書く", async () => {
    const { lines, open } = await setup();
    const { socket } = await open();
    const bytes = startup();
    socket.write(bytes.subarray(0, 3));
    await new Promise((resolve) => setTimeout(resolve, 20));
    socket.write(bytes.subarray(3));
    await vi.waitFor(() => expect(lines).toHaveLength(2));
    const line = lines[1];
    expect(line && "m" in line && { c: line.c, bytes: fromBase64(line.m) }).toStrictEqual({
      c: "1",
      bytes,
    });
  });

  it("SSLRequest には N を返し、CancelRequest は行にしない", async () => {
    const { lines, open } = await setup();
    const { socket, received } = await open();
    socket.write(special(80_877_103, 8));
    socket.write(special(80_877_102, 16));
    await vi.waitFor(() => expect(received).toStrictEqual([0x4e]));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(lines).toStrictEqual([{ ready: true }]);
  });

  it("標準入力の行の応答を、同じ ID の接続に書き、close の行で接続を閉じる", async () => {
    const { open, reply, input } = await setup();
    const first = await open();
    const second = await open();
    input.write("エコーの行\n");
    reply({ ready: true });
    reply({ c: "9", m: toBase64(Uint8Array.of(9)) });
    reply({ c: "2", m: toBase64(Uint8Array.of(1, 2, 3)) });
    await vi.waitFor(() => expect(second.received).toStrictEqual([1, 2, 3]));
    reply({ c: "2", close: true });
    await new Promise<void>((resolve) => second.socket.once("close", () => resolve()));
    expect(first.received).toStrictEqual([]);
  });

  it("接続が閉じたら、その ID の close の行を書く", async () => {
    const { lines, open } = await setup();
    const { socket } = await open();
    socket.end();
    await vi.waitFor(() => expect(lines.at(-1)).toStrictEqual({ c: "1", close: true }));
  });

  it("長さが壊れたメッセージを送った接続を閉じる", async () => {
    const { open } = await setup();
    const { socket } = await open();
    socket.write(new Uint8Array([0, 0, 0, 2, 0, 0, 0, 0]));
    await new Promise<void>((resolve) => socket.once("close", () => resolve()));
  });

  it("待ち受けられないときは、失敗する", async () => {
    await expect(
      startRelay({ path: "/nonexistent-dir/s", input: new PassThrough(), write: () => undefined }),
    ).rejects.toThrow();
  });
});
