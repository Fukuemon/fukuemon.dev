/**
 * 束ねた中継のスクリプトを Node の子プロセスで動かし、linkNodeToDatabase とつないで、#573 の 10 ケースの形を通す。
 * DB は偽物で、行の欠け、混ざり、順序の入れ替わりが無いことを確かめる。
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { type Socket, connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ScriptProcess } from "@fukuemon/node-runtime";
import type { WireProtocolDatabase } from "@fukuemon/sql-runtime";

import { linkNodeToDatabase } from "./database-link";
import { createFakeStatus } from "./test/fakes";

const { default: relaySource } = await import("./relay/main.ts?bundle");

const MiB = 1024 * 1024;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const cleanups: (() => void)[] = [];
afterEach(() => {
  // constraint: 中継のプロセスを止めてから、ソケットのディレクトリを消す
  for (let cleanup = cleanups.pop(); cleanup; cleanup = cleanups.pop()) cleanup();
});

/** 型の 1 バイトと長さを持つメッセージ。 */
function message(body: string): Uint8Array {
  const bytes = encoder.encode(body);
  const out = new Uint8Array(5 + bytes.length);
  out[0] = 0x51;
  new DataView(out.buffer).setInt32(1, 4 + bytes.length);
  out.set(bytes, 5);
  return out;
}

const bodyOf = (bytes: Uint8Array) => decoder.decode(bytes.subarray(5));

const concat = (parts: readonly Uint8Array[]) => new Uint8Array(Buffer.concat(parts));

/** 受けた問い合わせの本文を respond に渡し、返した本文を 1 つずつのメッセージにして返す。開始のメッセージには何も返さない。 */
function createDatabase(respond: (connection: string, body: string) => Promise<string[]>) {
  const closed: string[] = [];
  const queries: string[] = [];
  const database: WireProtocolDatabase & { status: ReturnType<typeof createFakeStatus> } = {
    status: createFakeStatus(),
    exchange: async (connection, request) => {
      if (request[0] !== 0x51) return { message: new Uint8Array() };
      const body = bodyOf(request);
      queries.push(body);
      return { message: concat((await respond(connection, body)).map(message)) };
    },
    close: (connection) => closed.push(connection),
  };
  return { database, closed, queries };
}

const echo = async (_: string, body: string) => [body];

/** startScript を、ファイルに書いたスクリプトを Node の子プロセスで動かすことで満たす。 */
function createNode(directory: string) {
  return {
    startScript: async (name: string, source: string, args: readonly string[] = []) => {
      const file = join(directory, name.replace(/\.mjs$/, "") + ".mjs");
      writeFileSync(file, source);
      const child = spawn(process.execPath, [file, ...args], {
        stdio: ["pipe", "pipe", "inherit"],
      });
      cleanups.push(() => child.kill());
      child.stdout.setEncoding("utf8");
      const script: ScriptProcess = {
        output: {
          subscribe: (onChunk) => {
            child.stdout.on("data", onChunk);
            return () => child.stdout.off("data", onChunk);
          },
        },
        write: (data) => void child.stdin.write(data),
        kill: () => void child.kill(),
        exit: new Promise((resolve) => child.on("exit", (code) => resolve(code ?? 1))),
      };
      return script;
    },
  };
}

/** ワイヤプロトコルの開始のメッセージ。 */
function startup(): Uint8Array {
  const params = encoder.encode("user\0postgres\0\0");
  const out = new Uint8Array(8 + params.length);
  new DataView(out.buffer).setInt32(0, out.length);
  new DataView(out.buffer).setInt32(4, 196_608);
  out.set(params, 8);
  return out;
}

async function setup(respond: (connection: string, body: string) => Promise<string[]> = echo) {
  const directory = mkdtempSync(join(tmpdir(), "link-"));
  cleanups.push(() => rmSync(directory, { recursive: true, force: true }));
  const socketPath = join(directory, "s");
  const fake = createDatabase(respond);
  const link = linkNodeToDatabase(createNode(directory), fake.database, {
    relaySource,
    socketPath,
  });
  cleanups.push(link.dispose);
  await link.ready;

  /** 接続して開始のメッセージを送る。receive は、届いたメッセージの本文を count 個まで待つ。 */
  const open = async () => {
    const socket: Socket = connect(socketPath);
    cleanups.push(() => socket.destroy());
    await new Promise<void>((resolve) => socket.once("connect", () => resolve()));
    const bodies: string[] = [];
    let buffer = Buffer.alloc(0);
    let chunks: Buffer[] = [];
    let length = 0;
    socket.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
      length += chunk.length;
      // constraint: 数 MB の応答は、1 つのメッセージが揃うまで連結しない
      const needed = buffer.length >= 5 ? 1 + buffer.readInt32BE(1) : 5;
      if (length < needed) return;
      buffer = Buffer.concat(chunks);
      let at = 0;
      while (buffer.length - at >= 5 && buffer.length - at >= 1 + buffer.readInt32BE(at + 1)) {
        const size = 1 + buffer.readInt32BE(at + 1);
        bodies.push(bodyOf(buffer.subarray(at, at + size)));
        at += size;
      }
      buffer = buffer.subarray(at);
      chunks = [buffer];
      length = buffer.length;
    });
    socket.write(startup());
    const receive = async (count: number) => {
      await vi.waitFor(() => expect(bodies).toHaveLength(count), { timeout: 10_000 });
      return bodies;
    };
    const query = (body: string) => socket.write(message(body));
    return { socket, query, receive };
  };
  return { ...fake, open };
}

describe("実際の中継のプロセス", { timeout: 30_000 }, () => {
  it.each([
    ["1 接続ずつ 5 回", 5, 1],
    ["8 接続の同時の 20 回", 8, 20],
    ["16 接続の同時の 10 回", 16, 10],
  ])("%s の応答を、接続ごとに順に返す", async (_, connections, queries) => {
    const context = await setup();
    const clients = await Promise.all(Array.from({ length: connections }, context.open));
    const results = await Promise.all(
      clients.map(async (client, connection) => {
        const sent = Array.from({ length: queries }, (__, index) => `${connection}:${index}`);
        for (const body of sent) client.query(body);
        return { sent, received: await client.receive(queries) };
      }),
    );
    for (const { sent, received } of results) expect(received).toStrictEqual(sent);
  });

  it("トランザクションを待つ接続の応答は、先の接続の commit の後に届く", async () => {
    let commit: () => void = () => undefined;
    const committed = new Promise<void>((resolve) => (commit = resolve));
    const order: string[] = [];
    const context = await setup(async (_, body) => {
      if (body === "select") await committed;
      if (body === "commit") commit();
      order.push(body);
      return [body];
    });
    const first = await context.open();
    const second = await context.open();
    first.query("begin");
    await first.receive(1);
    second.query("select");
    await vi.waitFor(() => expect(context.queries).toContain("select"));
    first.query("commit");
    await second.receive(1);
    expect(order).toStrictEqual(["begin", "commit", "select"]);
  });

  it.each([2, 5])("%i MiB の 1 つの応答を欠かさない", async (size) => {
    const body = "a".repeat(size * MiB);
    const context = await setup(async () => [body]);
    const client = await context.open();
    client.query("select");
    const [received] = await client.receive(1);
    expect(received === body).toBe(true);
  });

  it("約 5 MiB の 48545 行の応答を、順に欠かさない", async () => {
    const rows = Array.from({ length: 48_545 }, (_, index) => `${index}:${"x".repeat(96)}`);
    const context = await setup(async () => rows);
    const client = await context.open();
    client.query("select");
    const received = await client.receive(rows.length);
    expect(received.join("\n") === rows.join("\n")).toBe(true);
  });

  it("5 MiB の要求を、欠かさず DB に渡す", async () => {
    const context = await setup(async () => ["ok"]);
    const client = await context.open();
    const parameter = "p".repeat(5 * MiB);
    client.query(parameter);
    await client.receive(1);
    expect(context.queries[0] === parameter).toBe(true);
  });

  it("応答の途中で接続を閉じても、次の接続の応答が届く", async () => {
    const context = await setup(async (_, body) =>
      body === "large" ? ["a".repeat(2 * MiB)] : [body],
    );
    const first = await context.open();
    first.socket.once("data", () => first.socket.destroy());
    first.query("large");
    await vi.waitFor(() => expect(context.closed).toHaveLength(1), { timeout: 10_000 });
    const second = await context.open();
    second.query("select 42");
    expect(await second.receive(1)).toStrictEqual(["select 42"]);
  });

  it("問い合わせの直後に閉じたときは、要求を DB に渡してから接続を閉じる", async () => {
    const context = await setup();
    const client = await context.open();
    client.socket.end(message("select"));
    await vi.waitFor(() => expect(context.closed).toHaveLength(1));
    expect(context.queries).toStrictEqual(["select"]);
  });
});
