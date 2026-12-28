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
