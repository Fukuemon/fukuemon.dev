import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";

import {
  type FromWorker,
  RUN_WAIT_FAILED,
  createHandler,
  lastTransactionStatus,
  wireMessage as wire,
} from "./handler";

type Database = Pick<PGlite, "exec" | "execProtocolRaw" | "isInTransaction" | "close">;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const text = (value: string) => encoder.encode(`${value}\0`);
const query = (sql: string) => wire("Q", text(sql));
const parse = (sql: string) => wire("P", text(""), text(sql), new Uint8Array([0, 0]));
const sync = () => wire("S");
const emptyParams = new Uint8Array(2);
const bind = (value: string) =>
  wire(
    "B",
    text(""),
    text(""),
    emptyParams,
    new Uint8Array([0, 1, 0, 0, 0, value.length]),
    encoder.encode(value),
    emptyParams,
  );
const execute = () => wire("E", text(""), new Uint8Array(4));
const terminate = () => wire("X");

function startup(): Uint8Array {
  const params = text("user\0postgres\0database\0postgres\0");
  const out = new Uint8Array(8 + params.length);
  const view = new DataView(out.buffer);
  view.setInt32(0, out.length);
  view.setInt32(4, 196_608);
  out.set(params, 8);
  return out;
}

/** 応答のメッセージの種類と、DataRow の 1 つ目の列の文字列を並べる。 */
function readMessages(bytes: Uint8Array): { types: string; firstColumns: string[] } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let types = "";
  const firstColumns: string[] = [];
  let at = 0;
  while (at + 5 <= bytes.length) {
    const type = String.fromCharCode(bytes[at] ?? 0);
    const length = view.getInt32(at + 1);
    types += type;
    if (type === "D") {
      const size = view.getInt32(at + 7);
      firstColumns.push(decoder.decode(bytes.subarray(at + 11, at + 11 + size)));
    }
    at += 1 + length;
  }
  return { types, firstColumns };
}

function setup({
  create = () => PGlite.create(),
  runWaitMs,
}: { create?: (dataDir?: string) => Promise<Database>; runWaitMs?: number } = {}) {
  const posted: FromWorker[] = [];
  const handle = createHandler(create, (message) => posted.push(message), {
    ...(runWaitMs !== undefined && { runWaitMs }),
  });
  let nextId = 0;
  const reply = (id: number) =>
    vi.waitFor(() => {
      const found = posted.find(
        (message) =>
          (message.type === "response" ||
            message.type === "exchanged" ||
            message.type === "exchange-failed" ||
            message.type === "probed") &&
          message.id === id,
      );
      if (!found) throw new Error(`${id} の応答が無い`);
      return found;
    });
  const answered = (id: number) => posted.some((message) => "id" in message && message.id === id);
  const exchange = (connection: string, message: Uint8Array) => {
    const id = nextId++;
    void handle({ type: "exchange", id, connection, message });
    return id;
  };
  const exchanged = async (connection: string, message: Uint8Array) => {
    const found = await reply(exchange(connection, message));
    if (found.type !== "exchanged") throw new Error(JSON.stringify(found));
    return readMessages(found.message);
  };
  const run = (sql: string) => {
    const id = nextId++;
    void handle({ type: "run", id, sql });
    return id;
  };
  const ran = async (sql: string) => {
    const found = await reply(run(sql));
    if (found.type !== "response") throw new Error(JSON.stringify(found));
    return found.response;
  };
  const probed = async (sql: string) => {
    const id = nextId++;
    void handle({ type: "probe", id, sql });
    const found = await reply(id);
    if (found.type !== "probed") throw new Error(JSON.stringify(found));
    return found.row;
  };
  return { handle, posted, reply, answered, exchange, exchanged, run, ran, probed };
}

const lastRows = (response: Awaited<ReturnType<ReturnType<typeof setup>["ran"]>>) =>
  "error" in response ? response.error : response.results.at(-1)?.rows;

const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

describe("createHandler の run", () => {
  it("最後の文のほかの結果の行を、送らない", async () => {
    const { handle, ran } = setup();
    await handle({ type: "init" });
    const response = await ran("select 1; select 2;");
    expect("results" in response && response.results.map((result) => result.rows)).toStrictEqual([
      [],
      [[2]],
    ]);
  });

  it("init の前の run には、error を返す", async () => {
    const { ran } = setup();
    expect(await ran("select 1")).toStrictEqual({
      error: { message: "DB を起動していません" },
      ms: 0,
    });
  });

  it("結果を送れないときは、同じ id に error を返す", async () => {
    const posted: FromWorker[] = [];
    let failed = false;
    const handle = createHandler(
      async () => ({
        exec: async () => [],
        execProtocolRaw: async () => new Uint8Array(),
        isInTransaction: () => false,
        close: async () => undefined,
      }),
      (message) => {
        if (message.type === "response" && !failed) {
          failed = true;
          throw new Error("could not be cloned");
        }
        posted.push(message);
      },
    );
    await handle({ type: "init" });
    await handle({ type: "run", id: 3, sql: "select 1" });
    await vi.waitFor(() => expect(posted.at(-1)?.type).toBe("response"));
    const anyMs: unknown = expect.any(Number);
    expect(posted.at(-1)).toStrictEqual({
      type: "response",
      id: 3,
      response: { error: { message: "could not be cloned" }, ms: anyMs },
    });
  });

  it("要求の処理が投げても、後の要求を続ける", async () => {
    let calls = 0;
    const pg = await PGlite.create();
    const { handle, ran, run } = setup({
      create: async () => ({
        exec: (...args: Parameters<PGlite["exec"]>) => pg.exec(...args),
        execProtocolRaw: (message: Uint8Array) => pg.execProtocolRaw(message),
        isInTransaction: () => {
          calls += 1;
          if (calls === 1) throw new Error("boom");
          return pg.isInTransaction();
        },
        close: async () => undefined,
      }),
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await handle({ type: "init" });
    run("select 1");
    expect(lastRows(await ran("select 2"))).toStrictEqual([[2]]);
    expect(error).toHaveBeenCalledWith("DB の要求を処理できない", expect.any(Error));
    error.mockRestore();
  });
});

describe("createHandler のワイヤプロトコル", () => {
  it("開始のメッセージに認証の成功を返し、クエリに行と ReadyForQuery を返す", async () => {
    const { handle, exchanged } = setup();
    await handle({ type: "init" });
    expect((await exchanged("1", startup())).types).toMatch(/^R.*Z$/);
    const { types, firstColumns } = await exchanged("1", query("select 41 + 1"));
    const rowsAndReady: unknown = expect.stringMatching(/^TDC.*Z$/);
    expect({ types, firstColumns }).toMatchObject({
      types: rowsAndReady,
      firstColumns: ["42"],
    });
  });

  it("init の前の exchange には、error を返す", async () => {
    const { reply, exchange } = setup();
    expect(await reply(exchange("1", query("select 1")))).toStrictEqual({
      type: "exchange-failed",
      id: 0,
      error: { message: "DB を起動していません" },
    });
  });

  it("トランザクションの途中は、ほかの接続の要求を COMMIT まで待たせる", async () => {
    const { handle, exchanged, exchange, answered, reply } = setup();
    await handle({ type: "init" });
    await exchanged("a", query("create table t (id int)"));
    await exchanged("a", query("begin; insert into t values (1)"));
    const waiting = exchange("b", query("select count(*) from t"));
    await settle();
    expect(answered(waiting)).toBe(false);
    await exchanged("a", query("commit"));
    const found = await reply(waiting);
    expect(found.type === "exchanged" && readMessages(found.message).firstColumns).toStrictEqual([
      "1",
    ]);
  });

  it("拡張クエリの途中は、Sync までほかの接続の要求を待たせる", async () => {
    const { handle, exchanged, exchange, answered, reply } = setup();
    await handle({ type: "init" });
    expect((await exchanged("a", parse("select 1"))).types).toBe("1");
    const waiting = exchange("b", query("select 2"));
    await settle();
    expect(answered(waiting)).toBe(false);
    expect((await exchanged("a", sync())).types).toBe("Z");
    expect((await reply(waiting)).type).toBe("exchanged");
  });

  it("Terminate は PGlite に渡さず、空の応答を返し、ほかの接続を待たせない", async () => {
    const { handle, exchanged } = setup();
    await handle({ type: "init" });
    expect(await exchanged("a", terminate())).toStrictEqual({ types: "", firstColumns: [] });
    expect((await exchanged("b", query("select 1"))).firstColumns).toStrictEqual(["1"]);
  });

  it("トランザクションの途中で接続が切れたら、取り消して、ほかの接続の要求を通す", async () => {
    const { handle, exchanged, exchange, reply } = setup();
    await handle({ type: "init" });
    await exchanged("a", query("create table t (id int)"));
    await exchanged("a", query("begin; insert into t values (1)"));
    const waiting = exchange("b", query("select count(*) from t"));
    await handle({ type: "close", connection: "a" });
    const found = await reply(waiting);
    expect(found.type === "exchanged" && readMessages(found.message).firstColumns).toStrictEqual([
      "0",
    ]);
  });

  it("切れた接続の要求を処理している間に close が来たら、処理の後に取り消す", async () => {
    const pg = await PGlite.create();
    let release: () => void = () => undefined;
    const { handle, exchanged, exchange, reply } = setup({
      create: async () => ({
        exec: (...args: Parameters<PGlite["exec"]>) => pg.exec(...args),
        isInTransaction: () => pg.isInTransaction(),
        close: async () => undefined,
        execProtocolRaw: async (message: Uint8Array) => {
          const response = await pg.execProtocolRaw(message);
          if (message[0] === 0x51 && decoder.decode(message).includes("insert")) {
            await new Promise<void>((resolve) => (release = resolve));
          }
          return response;
        },
      }),
    });
    await handle({ type: "init" });
    await exchanged("a", query("create table t (id int)"));
    const inserting = exchange("a", query("begin; insert into t values (1)"));
    await settle();
    await handle({ type: "close", connection: "a" });
    release();
    await reply(inserting);
    expect((await exchanged("b", query("select count(*) from t"))).firstColumns).toStrictEqual([
      "0",
    ]);
  });

  it("切れた接続のトランザクションを取り消し終えるまで、SQL のペインの実行を始めない", async () => {
    const pg = await PGlite.create();
    let releaseSync: () => void = () => undefined;
    const { handle, exchanged, run, reply } = setup({
      create: async () => ({
        exec: (...args: Parameters<PGlite["exec"]>) => pg.exec(...args),
        isInTransaction: () => pg.isInTransaction(),
        close: async () => undefined,
        execProtocolRaw: async (message: Uint8Array) => {
          const response = await pg.execProtocolRaw(message);
          if (message[0] === 0x53) await new Promise<void>((resolve) => (releaseSync = resolve));
          return response;
        },
      }),
    });
    await handle({ type: "init" });
    await exchanged("a", query("create table t (id int)"));
    await exchanged("a", query("begin; insert into t values (1)"));
    await handle({ type: "close", connection: "a" });
    await settle();
    const inserting = run("insert into t values (2)");
    await settle();
    releaseSync();
    await reply(inserting);
    expect((await exchanged("b", query("select id from t"))).firstColumns).toStrictEqual(["2"]);
  });

  it("持っていない接続が切れても、ほかの接続の要求を止めない", async () => {
    const { handle, exchanged, exchange, answered } = setup();
    await handle({ type: "init" });
    await exchanged("a", query("begin"));
    const queued = exchange("b", query("select 1"));
    await handle({ type: "close", connection: "b" });
    await exchanged("a", query("commit"));
    await settle();
    expect(answered(queued)).toBe(false);
    expect((await exchanged("c", query("select 3"))).firstColumns).toStrictEqual(["3"]);
  });

  it("PGlite が投げたときは、error を返し、列を空ける", async () => {
    const pg = await PGlite.create();
    let fail = true;
    const { handle, reply, exchange, exchanged } = setup({
      create: async () => ({
        exec: (...args: Parameters<PGlite["exec"]>) => pg.exec(...args),
        isInTransaction: () => pg.isInTransaction(),
        close: async () => undefined,
        execProtocolRaw: async (message: Uint8Array) => {
          if (fail && message[0] === 0x51) {
            fail = false;
            throw new Error("wasm trap");
          }
          return pg.execProtocolRaw(message);
        },
      }),
    });
    await handle({ type: "init" });
    expect(await reply(exchange("a", query("select 1")))).toStrictEqual({
      type: "exchange-failed",
      id: 0,
      error: { message: "wasm trap" },
    });
    expect((await exchanged("b", query("select 2"))).firstColumns).toStrictEqual(["2"]);
  });

  it("切れた接続のトランザクションを取り消せなくても、列を空ける", async () => {
    const pg = await PGlite.create();
    const { handle, exchanged } = setup({
      create: async () => ({
        exec: async (...args: Parameters<PGlite["exec"]>) => {
          if (args[0] === "rollback") throw new Error("broken");
          return pg.exec(...args);
        },
        isInTransaction: () => pg.isInTransaction(),
        close: async () => undefined,
        execProtocolRaw: (message: Uint8Array) => pg.execProtocolRaw(message),
      }),
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await handle({ type: "init" });
    await exchanged("a", query("begin"));
    await handle({ type: "close", connection: "a" });
    await vi.waitFor(() =>
      expect(error).toHaveBeenCalledWith(
        "切れた接続のトランザクションを取り消せない",
        expect.any(Error),
      ),
    );
    error.mockRestore();
    await pg.exec("rollback");
    expect((await exchanged("b", query("select 1"))).firstColumns).toStrictEqual(["1"]);
  });
});

describe("createHandler の run とワイヤプロトコルの列", () => {
  it("ほかの接続のトランザクションの途中の run は、COMMIT の後に実行する", async () => {
    const { handle, exchanged, run, reply, answered } = setup();
    await handle({ type: "init" });
    await exchanged("a", query("create table t (id int)"));
    await exchanged("a", query("begin; insert into t values (1)"));
    const waiting = run("select count(*)::int from t");
    await settle();
    expect(answered(waiting)).toBe(false);
    await exchanged("a", query("commit"));
    const found = await reply(waiting);
    expect(found.type === "response" && lastRows(found.response)).toStrictEqual([[1]]);
  });

  it("ほかの接続のトランザクションが上限まで終わらないときは、run に error を返す", async () => {
    const { handle, exchanged, ran } = setup({ runWaitMs: 20 });
    await handle({ type: "init" });
    await exchanged("a", query("begin"));
    expect(await ran("select 1")).toStrictEqual({
      error: { message: RUN_WAIT_FAILED },
      ms: 0,
    });
  });

  it("ほかの接続が BEGIN を実行している間に来た run も、上限まで始まらないときは error を返す", async () => {
    const pg = await PGlite.create();
    let releaseBegin: () => void = () => undefined;
    const { handle, exchange, exchanged, ran, reply } = setup({
      runWaitMs: 20,
      create: async () => ({
        exec: (...args: Parameters<PGlite["exec"]>) => pg.exec(...args),
        isInTransaction: () => pg.isInTransaction(),
        close: async () => undefined,
        execProtocolRaw: async (message: Uint8Array) => {
          const response = await pg.execProtocolRaw(message);
          if (decoder.decode(message).includes("begin")) {
            await new Promise<void>((resolve) => (releaseBegin = resolve));
          }
          return response;
        },
      }),
    });
    await handle({ type: "init" });
    const beginning = exchange("a", query("begin"));
    await settle();
    expect(await ran("select 1")).toStrictEqual({ error: { message: RUN_WAIT_FAILED }, ms: 0 });
    releaseBegin();
    await reply(beginning);
    await exchanged("a", query("commit"));
  });

  it("上限の前に実行した run には、上限を過ぎても error を返さない", async () => {
    const { handle, exchanged, run, reply, posted } = setup({ runWaitMs: 40 });
    await handle({ type: "init" });
    await exchanged("a", query("begin"));
    const waiting = run("select 1");
    await exchanged("a", query("commit"));
    await reply(waiting);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(posted.filter((message) => "id" in message && message.id === waiting)).toHaveLength(1);
  });

  it("run がトランザクションを開いたままにしたときだけ、応答に inTransaction を付ける", async () => {
    const { handle, ran } = setup();
    await handle({ type: "init" });
    const opened = await ran("begin; select 1;");
    const closed = await ran("commit");
    expect({ opened: opened.inTransaction, closed: closed.inTransaction }).toStrictEqual({
      opened: true,
      closed: undefined,
    });
  });

  it("run が開いたままのトランザクションの間は、ワイヤプロトコルの要求を待たせる", async () => {
    const { handle, ran, exchange, answered, reply } = setup();
    await handle({ type: "init" });
    await ran("begin");
    const waiting = exchange("a", query("select 1"));
    await settle();
    expect(answered(waiting)).toBe(false);
    await ran("commit");
    expect((await reply(waiting)).type).toBe("exchanged");
  });
});

describe("createHandler の shutdown", () => {
  it("実行中の要求を終えてから、待つ要求を捨て、PGlite を閉じて shut を返し、後のメッセージは受けない", async () => {
    const posted: FromWorker[] = [];
    const calls: string[] = [];
    let release: () => void = () => undefined;
    const handle = createHandler(
      async () => ({
        exec: async (sql: string) => {
          calls.push(sql);
          await new Promise<void>((resolve) => (release = resolve));
          return [];
        },
        execProtocolRaw: async () => new Uint8Array(),
        isInTransaction: () => false,
        close: async () => {
          calls.push("close");
        },
      }),
      (message) => posted.push(message),
    );
    await handle({ type: "init" });
    await handle({ type: "run", id: 1, sql: "first" });
    await handle({ type: "run", id: 2, sql: "queued" });
    await vi.waitFor(() => expect(calls).toStrictEqual(["first"]));
    await handle({ type: "shutdown" });
    await handle({ type: "run", id: 3, sql: "later" });
    release();
    await vi.waitFor(() => expect(posted.at(-1)?.type).toBe("shut"));
    await settle();
    expect({
      calls,
      posted: posted.map((message) => ("id" in message ? message.id : message.type)),
    }).toStrictEqual({ calls: ["first", "close"], posted: ["ready", 1, "shut"] });
  });

  it("PGlite を閉じられなくても、失敗を残して shut を返す", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failure = new Error("close failed");
    const posted: FromWorker[] = [];
    const handle = createHandler(
      async () => ({
        exec: async () => [],
        execProtocolRaw: async () => new Uint8Array(),
        isInTransaction: () => false,
        close: async () => {
          throw failure;
        },
      }),
      (message) => posted.push(message),
    );
    await handle({ type: "init" });
    await handle({ type: "shutdown" });
    await vi.waitFor(() => expect(posted.at(-1)).toStrictEqual({ type: "shut" }));
    expect(error.mock.calls).toStrictEqual([["DB を閉じられない", failure]]);
    error.mockRestore();
  });
});

describe("createHandler の init", () => {
  it("保存する DB には、初めて作ったときだけ初期データの SQL を実行する", async () => {
    const pg = await PGlite.create();
    const dirs: (string | undefined)[] = [];
    const create = async (dataDir?: string) => {
      dirs.push(dataDir);
      return pg;
    };
    const first = setup({ create });
    await first.handle({
      type: "init",
      initialSql: "create table t (id int); insert into t values (1) -- 末尾のコメント",
      dataDir: "node/a",
    });
    const second = setup({ create });
    await second.handle({
      type: "init",
      initialSql: "insert into t values (2)",
      dataDir: "node/a",
    });
    expect({
      dirs,
      first: first.posted.map((message) => message.type),
      second: second.posted.map((message) => message.type),
      rows: lastRows(await second.ran("select id from t")),
    }).toStrictEqual({
      dirs: ["node/a", "node/a"],
      first: ["seeding", "ready"],
      second: ["ready"],
      rows: [[1]],
    });
  });

  it("保存する DB は、初期データの SQL が無くても、作ったことを記録する", async () => {
    const pg = await PGlite.create();
    const { handle, posted } = setup({ create: async () => pg });
    await handle({ type: "init", dataDir: "node/b" });
    expect(posted.map((message) => message.type)).toStrictEqual(["seeding", "ready"]);
  });

  it("保存しない DB で初期データの SQL が無いときは、そのまま ready を返す", async () => {
    const { handle, posted } = setup();
    await handle({ type: "init" });
    expect(posted).toStrictEqual([{ type: "ready" }]);
  });

  it("作った DB を読めないときは、init-failed を返す", async () => {
    const { handle, posted } = setup({
      create: async () => ({
        exec: async () => {
          throw new Error("idb broken");
        },
        execProtocolRaw: async () => new Uint8Array(),
        isInTransaction: () => false,
        close: async () => undefined,
      }),
    });
    await handle({ type: "init", dataDir: "node/c" });
    expect(posted).toStrictEqual([{ type: "init-failed", error: { message: "idb broken" } }]);
  });
});

describe("createHandler の probe", () => {
  it("Sync を挟んでも、接続の無名の準備済み文を消さない", async () => {
    const { handle, exchanged, probed } = setup();
    await handle({ type: "init" });
    await exchanged("a", startup());
    await exchanged("a", new Uint8Array([...parse("select $1::int"), ...sync()]));
    expect(await probed("select 1, null::text, true")).toStrictEqual(["1", null, "t"]);
    const bound = await exchanged("a", new Uint8Array([...bind("7"), ...execute(), ...sync()]));
    expect(bound.firstColumns).toStrictEqual(["7"]);
  });

  it("Execute で失敗した判定の次の判定は、成功する", async () => {
    const { handle, probed } = setup();
    await handle({ type: "init" });
    expect(await probed("select 1 / 0")).toBeUndefined();
    expect(await probed("select 1")).toStrictEqual(["1"]);
  });

  it("利用者が fukuemon_probe の名前で用意した文を消さない", async () => {
    const { handle, ran, probed } = setup();
    await handle({ type: "init" });
    await ran("prepare fukuemon_probe as select 7 as n");
    await probed("select 1");
    expect(lastRows(await ran("execute fukuemon_probe"))).toStrictEqual([[7]]);
  });

  it("失敗した判定の文を残さない", async () => {
    const { handle, ran, probed } = setup();
    await handle({ type: "init" });
    await probed("select 1 / 0");
    const left = await ran("select count(*)::int from pg_prepared_statements");
    expect(lastRows(left)).toStrictEqual([[0]]);
  });

  it("DB を起動していないときと、行が無いときは、行を返さない", async () => {
    const { handle, probed } = setup();
    expect(await probed("select 1")).toBeUndefined();
    await handle({ type: "init" });
    expect(await probed("select 1 where false")).toBeUndefined();
  });
});

describe("lastTransactionStatus", () => {
  it("最後の ReadyForQuery の状態を返す", () => {
    const ready = (status: string) => wire("Z", encoder.encode(status));
    const response = new Uint8Array([...ready("I"), ...wire("C", text("BEGIN")), ...ready("T")]);
    expect(lastTransactionStatus(response)).toBe("T");
  });

  it("ReadyForQuery が無いときと、状態のバイトが欠けたときは undefined を返す", () => {
    expect(lastTransactionStatus(wire("1"))).toBeUndefined();
    expect(lastTransactionStatus(new Uint8Array([0x5a, 0, 0, 0, 5]))).toBeUndefined();
  });

  it("長さが 4 より小さいメッセージで、読むのをやめる", () => {
    expect(lastTransactionStatus(new Uint8Array([0x43, 0xff, 0xff, 0xff, 0xff]))).toBeUndefined();
  });
});
