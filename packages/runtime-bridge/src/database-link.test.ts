import { describe, expect, it, vi } from "vitest";

import { linkNodeToDatabase } from "./database-link";
import { errorResponse, fromBase64, toBase64 } from "./relay/protocol";
import { createFakeDatabase, createFakeNode, flush } from "./test/fakes";

const options = { relaySource: "relay()", socketPath: "/tmp/.s.PGSQL.5432" };
const m = (...bytes: number[]) => toBase64(Uint8Array.from(bytes));

describe("linkNodeToDatabase", () => {
  it("中継のスクリプトを、ソケットのパスを引数にして起動し、ready の行で ready を解決する", async () => {
    const { node, started, script } = createFakeNode();
    const link = linkNodeToDatabase(node, createFakeDatabase().database, options);
    await flush();
    script.emit({ ready: true });
    await link.ready;
    expect(started).toStrictEqual([
      { name: "db-relay.mjs", source: "relay()", args: ["/tmp/.s.PGSQL.5432"] },
    ]);
  });

  it("中継の行のメッセージを DB に渡し、応答を同じ接続の行で返す。空の応答は返さない", async () => {
    const { node, script } = createFakeNode();
    const received: [string, number[]][] = [];
    const { database } = createFakeDatabase(async (connection, message) => {
      received.push([connection, Array.from(message)]);
      return { message: message[0] === 0x58 ? new Uint8Array() : Uint8Array.of(7) };
    });
    linkNodeToDatabase(node, database, options);
    await flush();
    script.emit({ c: "1", m: m(1, 2) });
    script.emit({ c: "2", m: m(0x58) });
    await vi.waitFor(() => expect(received).toHaveLength(2));
    await flush();
    expect({ received, written: script.written }).toStrictEqual({
      received: [
        ["1", [1, 2]],
        ["2", [0x58]],
      ],
      written: [{ c: "1", m: m(7) }],
    });
  });

  it("DB が error を返したときは、ErrorResponse を返して接続を閉じる", async () => {
    const { node, script } = createFakeNode();
    const { database } = createFakeDatabase(async () => ({ error: { message: "読み込めません" } }));
    linkNodeToDatabase(node, database, options);
    await flush();
    script.emit({ c: "1", m: m(1) });
    await vi.waitFor(() => expect(script.written).toHaveLength(2));
    const [first] = script.written;
    expect({
      error: first && "m" in first ? Array.from(fromBase64(first.m)) : [],
      close: script.written[1],
    }).toStrictEqual({
      error: Array.from(errorResponse("読み込めません")),
      close: { c: "1", close: true },
    });
  });

  it("close の行で、DB に接続を閉じさせ、後から届いた応答を捨てる", async () => {
    const { node, script } = createFakeNode();
    let answer: () => void = () => undefined;
    const fake = createFakeDatabase(
      () =>
        new Promise((resolve) => {
          answer = () => resolve({ message: Uint8Array.of(1) });
        }),
    );
    linkNodeToDatabase(node, fake.database, options);
    await flush();
    script.emit({ c: "1", m: m(1) });
    script.emit({ c: "1", close: true });
    script.emit({ c: "5", close: true });
    answer();
    await flush();
    expect({ closed: fake.closed, written: script.written }).toStrictEqual({
      closed: ["1"],
      written: [],
    });
  });

  it("中継のプロセスが ready の前に終了したら、ready が失敗し、知っている接続を閉じさせる", async () => {
    const { node, script } = createFakeNode();
    const fake = createFakeDatabase(() => new Promise(() => undefined));
    const link = linkNodeToDatabase(node, fake.database, options);
    await flush();
    script.emit({ c: "3", m: m(1) });
    script.finish(1);
    await expect(link.ready).rejects.toThrow("DB の中継のプロセスが終了した: 1");
    expect(fake.closed).toStrictEqual(["3"]);
  });

  it("中継のプロセスの終了が失敗しても、ready が失敗する", async () => {
    const { node, script } = createFakeNode();
    const link = linkNodeToDatabase(node, createFakeDatabase().database, options);
    await flush();
    script.fail(new Error("teardown"));
    await expect(link.ready).rejects.toThrow("DB の中継のプロセスが終了した");
  });

  it("dispose で、中継のプロセスを止め、購読を外し、知っている接続を閉じさせる", async () => {
    const { node, script } = createFakeNode();
    const fake = createFakeDatabase(() => new Promise(() => undefined));
    const link = linkNodeToDatabase(node, fake.database, options);
    await flush();
    script.emit({ c: "4", m: m(1) });
    link.dispose();
    link.dispose();
    expect({
      killed: script.state.killed,
      listeners: script.listeners(),
      closed: fake.closed,
    }).toStrictEqual({ killed: true, listeners: 0, closed: ["4"] });
  });

  it("起動を待つ間に dispose したら、起動した中継のプロセスを止める", async () => {
    const { node, script } = createFakeNode();
    const link = linkNodeToDatabase(node, createFakeDatabase().database, options);
    link.dispose();
    await flush();
    expect(script.state.killed).toBe(true);
  });
});
