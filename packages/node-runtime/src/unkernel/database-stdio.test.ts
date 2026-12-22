/**
 * DB の中継が使う startScript の標準入出力を、#573 の 10 ケースの形で通す。
 * 中継と DB は偽物で、行の欠け、混ざり、順序の入れ替わりが無いことだけを確かめる。
 */
import { assert, describe, expect, it, vi } from "vitest";

import { bootWithBackend } from "../runtime";
import { bytes, createFakeLocks, createFakePage, createFakeVm } from "../test/fake-vm";
import { createBackend } from "./backend";

async function startRelay() {
  const fake = createFakeVm();
  const backend = createBackend(
    {
      checkSupport: async () => ({ ok: true }),
      isIsolated: () => true,
      fetchManifest: async () => ({
        osId: "os",
        nmId: "nm",
        unkernelVersion: "0",
        os: { path: "os" },
        nm: { path: "nm" },
        kernel: { path: "kernel" },
        notice: { os: "n", nm: "n", kernel: "n" },
        sbom: { os: "s", nm: "s", kernel: "s" },
      }),
      launch: async () => fake.vm,
      removeDisk: async () => undefined,
      diskStore: { read: async () => undefined, write: async () => undefined },
      locks: createFakeLocks().locks,
      page: createFakePage(),
    },
    { materialId: "m", previewOrigin: "https://preview.example" },
  );
  const runtime = await bootWithBackend(backend, { files: {} });
  const process = await runtime.startScript("db-relay.mjs", "relay", ["/tmp/.s.PGSQL.5432"]);
  const relay = fake.pipes.at(-1);
  if (!relay) throw new Error("中継が起動していない");
  let output = "";
  process.output.subscribe((chunk) => {
    output += chunk;
  });
  const lines = () => output.split("\n").slice(0, -1);
  const received = async (count: number) => {
    await vi.waitFor(() => expect(lines()).toHaveLength(count));
    return lines();
  };
  return { fake, runtime, process, relay, received };
}

const line = (connection: number, index: number, body = "") => `${connection}:${index}:${body}\n`;

/** 中継の出力を、小さい塊に分けて流す。 */
const emit = (out: (chunk: Uint8Array) => void, text: string, size = 65_536) => {
  const data = bytes(text);
  for (let at = 0; at < data.length; at += size) out(data.subarray(at, at + size));
};

const MiB = 1024 * 1024;

describe("startScript の標準入出力", () => {
  it.each([
    ["1 接続ずつ 5 回", 5, 1],
    ["8 接続の同時の 20 回", 8, 20],
    ["16 接続の同時の 10 回", 16, 10],
  ])("%s の行を、書いた順に欠かさず往復する", async (_, connections, queries) => {
    const context = await startRelay();
    context.relay.onInput((chunk) => {
      assert(typeof chunk === "string");
      context.relay.out(chunk);
    });
    const written = Array.from({ length: queries }, (__, query) =>
      Array.from({ length: connections }, (___, connection) => line(connection, query)),
    ).flat();
    for (const text of written) context.process.write(text);
    const echoed = await context.received(written.length);
    expect(echoed.map((text) => `${text}\n`)).toStrictEqual(written);
  });

  it("トランザクションを待つ接続の応答は、先の接続の後に届く", async () => {
    const context = await startRelay();
    context.relay.out(line(1, 0, "begin"));
    await context.received(1);
    context.process.write(line(2, 0, "select"));
    context.relay.out(line(1, 1, "commit"));
    context.relay.out(line(2, 0, "row"));
    expect(await context.received(3)).toStrictEqual(["1:0:begin", "1:1:commit", "2:0:row"]);
    expect(context.relay.input).toStrictEqual([line(2, 0, "select")]);
  });

  it.each([2, 5])("%i MiB の 1 行の応答を欠かさない", async (size) => {
    const context = await startRelay();
    const body = "a".repeat(size * MiB);
    emit(context.relay.out, line(1, 0, body));
    expect(await context.received(1)).toStrictEqual([`1:0:${body}`]);
  });

  it("約 5 MiB の 48545 行の応答を、順に欠かさない", async () => {
    const context = await startRelay();
    const rows = Array.from({ length: 48_545 }, (_, index) => line(1, index, "x".repeat(96)));
    emit(context.relay.out, rows.join(""), 4_095);
    expect((await context.received(rows.length)).join("\n")).toBe(rows.join("").slice(0, -1));
  });

  it("5 MiB の要求を、1 回の書き込みのまま渡す", async () => {
    const context = await startRelay();
    const parameter = line(1, 0, "p".repeat(5 * MiB));
    context.process.write(parameter);
    await vi.waitFor(() => expect(context.relay.input).toStrictEqual([parameter]));
  });

  it("応答の途中で接続を閉じても、次の接続の応答が届く", async () => {
    const context = await startRelay();
    context.relay.out("1:0:par");
    context.process.write('{"c":"1","close":true}\n');
    context.relay.out("tial\n");
    context.process.write(line(2, 0, "select 42"));
    context.relay.out(line(2, 0, "42"));
    expect(await context.received(2)).toStrictEqual(["1:0:partial", "2:0:42"]);
    expect(context.relay.input).toHaveLength(2);
  });

  it("問い合わせの直後に閉じたときは、要求と切断をこの順に渡し、終了の前の出力を読み切る", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const context = await startRelay();
    context.process.write(line(1, 0, "select"));
    context.process.write(line(1, 1, "close"));
    await vi.waitFor(() =>
      expect(context.relay.input).toStrictEqual([line(1, 0, "select"), line(1, 1, "close")]),
    );
    context.relay.error("diagnostic");
    context.relay.out(line(1, 0, "last"));
    context.relay.finish(0);
    expect(await context.process.exit).toBe(0);
    expect(await context.received(1)).toStrictEqual(["1:0:last"]);
    expect(warn).toHaveBeenCalledWith("diagnostic");
    warn.mockRestore();
  });
});
