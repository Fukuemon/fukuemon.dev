import { createInProcessDatabase } from "@fukuemon/sql-runtime/testing";
import { describe, expect, it } from "vitest";

import { watchDatabaseWrites } from "./database-write-watch.adapter";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function wire(type: string, ...parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(5 + length);
  out[0] = type.charCodeAt(0);
  new DataView(out.buffer).setInt32(1, 4 + length);
  let at = 5;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const text = (value: string) => encoder.encode(`${value}\0`);
const concat = (...parts: Uint8Array[]) => new Uint8Array(parts.flatMap((part) => [...part]));
const query = (sql: string) => wire("Q", text(sql));
const none = new Uint8Array(2);
const sync = () => wire("S");
const startup = () => {
  const params = text("user\0postgres\0database\0postgres\0");
  const out = new Uint8Array(8 + params.length);
  const view = new DataView(out.buffer);
  view.setInt32(0, out.length);
  view.setInt32(4, 196_608);
  out.set(params, 8);
  return out;
};

const INSERT = "insert into t values (1)";
const SCHEMA = "create table t (id int)";

/** 応答の後に非同期で進む判定を、終わるまで進める。 */
const settle = () => new Promise((resolve) => setTimeout(resolve, 100));

const watch = (initialSql = SCHEMA) => {
  const fake = createInProcessDatabase({ initialSql, storageName: "node/test" });
  const database = watchDatabaseWrites(fake.database);
  const paths = {
    "SQL のペイン": (sql: string) => database.run(sql),
    "Node のコード": (sql: string) => database.exchange("1", query(sql)),
  };
  const state = async () => {
    await settle();
    return {
      written: database.databaseWritten.getSnapshot(),
      open: database.inTransaction.getSnapshot(),
    };
  };
  const written = async () => (await state()).written;
  /** DB を読み込み、ワイヤプロトコルの接続を始める。 */
  const connect = async (...connections: string[]) => {
    await database.load();
    for (const connection of connections) await database.exchange(connection, startup());
    await settle();
  };
  return { ...fake, database, paths, state, written, connect };
};

describe.each(["SQL のペイン", "Node のコード"] as const)("%s", (path) => {
  const start = async () => {
    const watched = watch();
    await watched.connect("1");
    const send = async (...statements: string[]) => {
      for (const sql of statements) {
        await watched.paths[path](sql);
        await settle();
      }
      return watched.state();
    };
    return { ...watched, send };
  };

  it("読むだけの実行では、書き換えた扱いにしない", async () => {
    const { send } = await start();
    expect(await send("select 1")).toStrictEqual({ written: false, open: false });
  });

  it("確定した書き込みで、書き換えた扱いにする", async () => {
    const { send } = await start();
    expect(await send("select 1", INSERT)).toStrictEqual({ written: true, open: false });
  });

  it("トランザクションを開いている間は、未確定にする", async () => {
    const { send } = await start();
    expect(await send("begin", INSERT)).toStrictEqual({ written: false, open: true });
  });

  it("COMMIT すると、書き換えた扱いにする", async () => {
    const { send } = await start();
    expect(await send("begin", INSERT, "commit")).toStrictEqual({ written: true, open: false });
  });

  it("ROLLBACK で取り消した書き込みは、書き換えた扱いにしない", async () => {
    const { send } = await start();
    expect(await send("begin", INSERT, "rollback")).toStrictEqual({ written: false, open: false });
  });

  it("clear すると、どちらも false に戻す", async () => {
    const { send, database, state } = await start();
    await send(INSERT, "begin");
    await database.clear();
    expect(await state()).toStrictEqual({ written: false, open: false });
  });

  it("未確定のトランザクションの途中で停止すると、安全側に書き換えた扱いにする", async () => {
    const { send, stop, state } = await start();
    await send("begin");
    stop();
    expect(await state()).toStrictEqual({ written: true, open: false });
  });

  it("判定が済んだ後の停止は、書き換えた扱いにしない", async () => {
    const { send, stop, state } = await start();
    await send("select 1");
    stop();
    expect(await state()).toStrictEqual({ written: false, open: false });
  });
});

describe("Node の無名の準備済み文", () => {
  it("Sync の後の Bind が、判定を挟んでも成功する", async () => {
    const { database, connect, written } = watch();
    await connect("1");
    const parse = wire("P", text(""), text("select $1::int"), none);
    await database.exchange("1", concat(parse, sync()));
    await settle();
    const value = encoder.encode("7");
    const bind = wire(
      "B",
      text(""),
      text(""),
      none,
      new Uint8Array([0, 1, 0, 0, 0, value.length]),
      value,
      none,
    );
    const execute = wire("E", text(""), new Uint8Array(4));
    const response = await database.exchange("1", concat(bind, execute, sync()));
    const received = "message" in response ? decoder.decode(response.message) : "";
    expect({ failed: received.includes("26000"), written: await written() }).toStrictEqual({
      failed: false,
      written: false,
    });
  });
});

describe("停止と接続をまたぐ扱い", () => {
  it("確定した後に同じ実行で次のトランザクションを開いて停止しても、書き換えた扱いにする", async () => {
    const { database, connect, stop, written } = watch();
    await connect();
    await database.run(`begin; ${INSERT}; commit; begin`);
    await settle();
    stop();
    expect(await written()).toBe(true);
  });

  it("待ったまま閉じた接続は、後の停止で書き換えた扱いにしない", async () => {
    const { database, connect, stop, written } = watch();
    await connect("a", "b");
    await database.exchange("a", query("begin"));
    void database.exchange("b", query("select 1"));
    await settle();
    database.close("b");
    await database.exchange("a", query("commit"));
    await settle();
    stop();
    expect(await written()).toBe(false);
  });

  it("開いたトランザクションを持つ接続を閉じた後の停止は、書き換えた扱いにしない", async () => {
    const { database, connect, stop, state } = watch();
    await connect("a");
    await database.exchange("a", query("begin"));
    await database.exchange("a", query(INSERT));
    database.close("a");
    await settle();
    stop();
    expect(await state()).toStrictEqual({ written: false, open: false });
  });

  it.each([
    ["commit", true],
    ["rollback", false],
  ])("ほかの接続が待つ間の %s は、結果に合わせる", async (end, expected) => {
    const { database, connect, written } = watch();
    await connect("a", "b");
    await database.exchange("a", query("begin"));
    await database.exchange("a", query(INSERT));
    const waiting = database.exchange("b", query("select 1"));
    await database.exchange("a", query(end));
    await waiting;
    expect(await written()).toBe(expected);
  });

  it("失敗した COMMIT は、書き換えた扱いにしない", async () => {
    const { database, connect, state } = watch(
      "create table t (id int unique deferrable initially deferred); insert into t values (1)",
    );
    await connect();
    await database.run(`begin; ${INSERT}`);
    await database.run("commit");
    expect(await state()).toStrictEqual({ written: false, open: false });
  });

  it.each([INSERT, "select 1"])(
    "%s の応答の前に停止すると、安全側に書き換えた扱いにする",
    async (sql) => {
      const { database, connect, hold, stop, written } = watch();
      await connect();
      hold();
      void database.run(sql);
      await settle();
      stop();
      expect(await written()).toBe(true);
    },
  );

  it("読み込みに失敗した後の読むだけの実行は、書き換えた扱いにしない", async () => {
    const { database, failNextLoad, written } = watch();
    failNextLoad();
    await database.run("select 1");
    await settle();
    await database.run("select 1");
    expect(await written()).toBe(false);
  });
});

describe("clear と遅い応答", () => {
  it("clear の前の要求の応答が遅れて届いても、書き換えた扱いにしない", async () => {
    const { database, connect, hold, written } = watch();
    await connect();
    const release = hold();
    void database.run(INSERT);
    await settle();
    const cleared = database.clear();
    release();
    await cleared;
    await database.run("select 1");
    expect(await written()).toBe(false);
  });

  it("判定の前の clear が失敗すると、書き換えた扱いにする", async () => {
    const { database, connect, hold, failNextDelete, written } = watch();
    await connect();
    hold();
    void database.run(INSERT);
    await settle();
    failNextDelete();
    await expect(database.clear()).rejects.toThrow();
    expect(await written()).toBe(true);
  });

  it("判定が済んだ後の clear が失敗しても、書き換えた扱いにしない", async () => {
    const { database, connect, failNextDelete, written } = watch();
    await connect();
    await database.run("select 1");
    await settle();
    failNextDelete();
    await expect(database.clear()).rejects.toThrow();
    expect(await written()).toBe(false);
  });
});
