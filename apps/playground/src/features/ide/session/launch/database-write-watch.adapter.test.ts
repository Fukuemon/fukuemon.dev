import type { DatabaseStatus, SqlResponse } from "@fukuemon/sql-runtime";
import type { LoadPhase, WorkerSqlDatabase } from "@fukuemon/sql-runtime/worker";
import { describe, expect, it } from "vitest";

import { WRITE_PROBE_SQL } from "../../../../domain/database/write-probe.logic";
import { createStore } from "../../../../shared/store/store";
import { watchDatabaseWrites } from "./database-write-watch.adapter";

const rows = (...values: unknown[]): SqlResponse => ({
  results: [
    {
      fields: [],
      fieldTypes: [],
      rows: [values],
      affectedRows: 0,
      totalRows: 1,
      truncated: false,
    },
  ],
  ms: 1,
});

/** "insert" でトランザクション ID を進め、"begin" から "commit" か "rollback" まで開いたままにする、1 セッションの偽物の DB。 */
function fakeDatabase() {
  let next = 100;
  let open = false;
  let committed = false;
  const sent: string[] = [];
  const status = createStore<DatabaseStatus>({ kind: "ready" });
  const execute = (sql: string) => {
    if (sql === "begin") open = true;
    if (sql === "insert") {
      next += 1;
      committed = !open;
    }
    if (sql === "commit" || sql === "rollback") {
      committed = sql === "commit";
      open = false;
    }
  };
  const database: WorkerSqlDatabase = {
    status,
    phase: createStore<LoadPhase>({ kind: "ready" }),
    load: async () => undefined,
    clear: async () => undefined,
    close: () => {
      open = false;
      committed = false;
    },
    run: async (sql) => {
      sent.push(sql);
      if (sql === WRITE_PROBE_SQL) return rows(String(next), false);
      if (sql.startsWith("select exists")) return rows(committed);
      execute(sql);
      return { results: [], ms: 1, ...(open && { inTransaction: true }) };
    },
    exchange: async (_, message) => {
      execute(new TextDecoder().decode(message));
      const state = (open ? "T" : "I").charCodeAt(0);
      return { message: new Uint8Array([0x5a, 0, 0, 0, 5, state]) };
    },
  };
  return { database, status, sent };
}

/** 応答の後に非同期で進む判定を、終わるまで進める。 */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const watch = () => {
  const fake = fakeDatabase();
  const database = watchDatabaseWrites(fake.database);
  const paths = {
    "SQL のペイン": (sql: string) => database.run(sql),
    "Node のコード": (sql: string) => database.exchange("1", new TextEncoder().encode(sql)),
  };
  const state = async () => {
    await settle();
    return {
      written: database.databaseWritten.getSnapshot(),
      open: database.inTransaction.getSnapshot(),
    };
  };
  return { ...fake, database, paths, state };
};

describe.each(["SQL のペイン", "Node のコード"] as const)("%s", (path) => {
  const start = () => {
    const watched = watch();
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
    expect(await start().send("select")).toStrictEqual({ written: false, open: false });
  });

  it("確定した書き込みで、書き換えた扱いにする", async () => {
    expect(await start().send("select", "insert")).toStrictEqual({ written: true, open: false });
  });

  it("トランザクションを開いている間は、未確定にする", async () => {
    expect(await start().send("begin", "insert")).toStrictEqual({ written: false, open: true });
  });

  it("COMMIT すると、書き換えた扱いにする", async () => {
    expect(await start().send("begin", "insert", "commit")).toStrictEqual({
      written: true,
      open: false,
    });
  });

  it("ROLLBACK で取り消した書き込みは、書き換えた扱いにしない", async () => {
    expect(await start().send("begin", "insert", "rollback")).toStrictEqual({
      written: false,
      open: false,
    });
  });

  it("clear すると、どちらも false に戻す", async () => {
    const watched = start();
    await watched.send("insert", "begin");
    await watched.database.clear();
    expect(await watched.state()).toStrictEqual({ written: false, open: false });
  });

  it("DB が停止すると、未確定のトランザクションを残さない", async () => {
    const watched = start();
    await watched.send("begin");
    watched.status.set({ kind: "stopped", reason: "停止" });
    expect(await watched.state()).toStrictEqual({ written: false, open: false });
  });
});

describe("経路をまたぐ扱い", () => {
  it("SQL のペインがトランザクションを開いている間は、印を読む SQL を送らない", async () => {
    const { paths, sent, state } = watch();
    await paths["SQL のペイン"]("begin");
    await state();
    const before = sent.filter((sql) => sql === WRITE_PROBE_SQL).length;
    await paths["SQL のペイン"]("insert");
    await state();
    expect(sent.filter((sql) => sql === WRITE_PROBE_SQL)).toHaveLength(before);
  });

  it("Node の接続を閉じると、未確定のトランザクションを残さず、書き換えた扱いにしない", async () => {
    const { database, paths, state } = watch();
    await paths["Node のコード"]("begin");
    await paths["Node のコード"]("insert");
    database.close("1");
    expect(await state()).toStrictEqual({ written: false, open: false });
  });
});
