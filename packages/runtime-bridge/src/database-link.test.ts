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

/** 最後に ReadyForQuery の状態 status を持つ応答。status を省くと、ReadyForQuery の無い応答（Sync を送らない拡張クエリ）になる。 */
const reply = (status?: "I" | "T" | "E") => ({
  message: status ? Uint8Array.of(0x5a, 0, 0, 0, 5, status.charCodeAt(0)) : Uint8Array.of(0x31),
});

const IN_USE = "DB は別のタブで使っています。この画面の「このタブで使う」を押してください。";
const STOPPED = "DB の Web Worker が止まりました";

const STATES = ["I", "T", "E"] as const;

describe("linkNodeToDatabase の、DB を使えなくなったときの接続", () => {
  /** 接続ごとの応答を、メッセージの 1 バイト目で決める。0 は解決を answer まで待つ。 */
  async function setup() {
    const answers: (() => void)[] = [];
    const received: [string, number][] = [];
    const fake = createFakeDatabase(async (connection, message) => {
      const [kind = 0, status = 0] = message;
      received.push([connection, kind]);
      const state = STATES.find((item) => item.charCodeAt(0) === status);
      if (kind === 0) await new Promise<void>((resolve) => answers.push(resolve));
      return reply(state);
    });
    const { node, script } = createFakeNode();
    const link = linkNodeToDatabase(node, fake.database, options);
    await flush();
    const send = async (c: string, status?: "I" | "T" | "E", { hold = false } = {}) => {
      script.emit({ c, m: m(hold ? 0 : 1, status ? status.charCodeAt(0) : 0) });
      await flush();
    };
    const answer = async () => {
      answers.shift()?.();
      await flush();
    };
    /** 書いた行のうち、ErrorResponse と close を、接続ごとに読める形にする。 */
    const ended = () =>
      script.written.flatMap((line) => {
        if ("close" in line) return [`${line.c} close`];
        if (!("m" in line)) return [];
        const bytes = fromBase64(line.m);
        return bytes[0] === 0x45 ? [`${line.c} error ${errorText(bytes)}`] : [];
      });
    return { ...fake, script, link, received, send, answer, ended };
  }

  const errorText = (bytes: Uint8Array) =>
    [IN_USE, STOPPED].find((text) => toBase64(errorResponse(text)) === toBase64(bytes)) ??
    "ほかの文";

  it("切り替えでは、トランザクションの途中の接続だけを ErrorResponse で閉じ、後から届いたメッセージを DB に渡さない", async () => {
    const context = await setup();
    await context.send("1", "T");
    await context.send("2", "I");
    await context.send("3", "E");
    context.status.set({ kind: "switched" });
    context.status.set({ kind: "switched", interrupted: true });
    context.status.set({ kind: "ready" });
    await context.send("1", "I");
    await context.send("2", "I");
    expect({
      ended: context.ended(),
      closed: context.closed,
      received: context.received.map(([c]) => c),
    }).toStrictEqual({
      ended: [`1 error ${IN_USE}`, "1 close", `3 error ${IN_USE}`, "3 close"],
      closed: ["1", "3"],
      received: ["1", "2", "3", "2"],
    });
  });

  it("切り替えの間に終わった応答は返し、途中のままなら続けて閉じる。途中でなければ閉じない", async () => {
    const context = await setup();
    await context.send("1", "T", { hold: true });
    await context.send("2", "I", { hold: true });
    context.status.set({ kind: "switched" });
    const atSwitch = context.ended();
    await context.answer();
    await context.answer();
    expect({
      atSwitch,
      ended: context.ended(),
      closed: context.closed,
      answered: context.script.written.map((line) => ("c" in line ? line.c : "")),
    }).toStrictEqual({
      atSwitch: [],
      ended: [`1 error ${IN_USE}`, "1 close"],
      closed: ["1"],
      answered: ["1", "1", "1", "2"],
    });
  });

  it("T の接続が応答を待つ間の切り替えでは閉じず、応答が I なら応答だけを返す", async () => {
    const context = await setup();
    await context.send("1", "T");
    await context.send("1", "I", { hold: true });
    context.status.set({ kind: "switched" });
    const atSwitch = context.ended();
    await context.answer();
    expect({
      atSwitch,
      ended: context.ended(),
      closed: context.closed,
      answered: context.script.written.length,
    }).toStrictEqual({ atSwitch: [], ended: [], closed: [], answered: 2 });
  });

  it.each([
    { last: "I", ended: [], closed: [] },
    { last: "T", ended: [`1 error ${IN_USE}`, "1 close"], closed: ["1"] },
  ] as const)(
    "応答を 2 つ待つ接続は、1 つ目の応答では閉じず、2 つ目の応答 $last の後に判定する",
    async ({ last, ended, closed }) => {
      const context = await setup();
      await context.send("1", "T", { hold: true });
      await context.send("1", last, { hold: true });
      context.status.set({ kind: "switched" });
      await context.answer();
      const afterFirst = context.ended();
      await context.answer();
      expect({
        afterFirst,
        ended: context.ended(),
        closed: context.closed,
      }).toStrictEqual({ afterFirst: [], ended, closed });
    },
  );

  it("切り替えでは、Sync を送っていないだけの接続は閉じない。begin の後のカーソルは閉じる", async () => {
    const context = await setup();
    await context.send("1");
    await context.send("2", "T");
    await context.send("2");
    context.status.set({ kind: "switched" });
    expect(context.closed).toStrictEqual(["2"]);
  });

  it("Web Worker の異常終了では、トランザクションと Sync の前の拡張クエリの途中の接続を閉じる", async () => {
    const context = await setup();
    await context.send("1", "T");
    await context.send("2", "I");
    await context.send("3");
    context.status.set({ kind: "stopped", reason: "異常終了" });
    expect({ ended: context.ended(), closed: context.closed }).toStrictEqual({
      ended: [`1 error ${STOPPED}`, "1 close", `3 error ${STOPPED}`, "3 close"],
      closed: ["1", "3"],
    });
  });

  it("dispose で、DB の状態の購読を外す", async () => {
    const context = await setup();
    context.link.dispose();
    expect(context.status.listeners()).toBe(0);
  });
});
