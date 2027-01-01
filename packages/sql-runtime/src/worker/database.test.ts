import { PGlite } from "@electric-sql/pglite";
import { assert, describe, expect, it, vi } from "vitest";

import type { SqlResponse } from "../index";
import { type WorkerLike, type WorkerSqlDatabase, createWorkerDatabase } from "./database";
import { type FromWorker, type ToWorker, createHandler } from "./handler";
import { type LockManagerLike, databaseLockName } from "./lock";

type Create = (
  dataDir?: string,
) => Promise<Pick<PGlite, "exec" | "execProtocolRaw" | "isInTransaction">>;

/** メッセージを、同じスレッドの handler に渡す偽物の Web Worker。terminate の後も、crash でイベントを送れる。 */
function createFakeWorker(create: Create) {
  const events = new EventTarget();
  const received: ToWorker[] = [];
  const handle = createHandler(create, (message: FromWorker) => {
    if (!worker.terminated) events.dispatchEvent(new MessageEvent("message", { data: message }));
  });
  const worker = {
    terminated: false,
    received,
    addEventListener: ((type, listener) => {
      events.addEventListener(type, listener);
    }) satisfies WorkerLike["addEventListener"],
    postMessage(message: ToWorker) {
      received.push(message);
      void handle(message);
    },
    terminate() {
      worker.terminated = true;
    },
    send(data: unknown) {
      events.dispatchEvent(new MessageEvent("message", { data }));
    },
    crash(message?: string) {
      events.dispatchEvent(Object.assign(new Event("error"), { message }));
    },
  };
  return worker;
}

/** タブで共有する Web Locks の偽物。渡した名前のロックは、返すまで使用中になる。 */
function createFakeLocks() {
  const held = new Set<string>();
  const locks: LockManagerLike = {
    request: async (name, _options, callback) => {
      if (held.has(name)) return callback(null);
      held.add(name);
      await callback({});
      held.delete(name);
    },
  };
  return { locks, held };
}

const setup = (
  options: {
    locks?: () => LockManagerLike | undefined;
    initialSql?: string;
    create?: Create;
    storageName?: string;
    deleteStorage?: (name: string) => Promise<void>;
  } = {},
) => {
  const workers: ReturnType<typeof createFakeWorker>[] = [];
  const tabs = createFakeLocks();
  const database = createWorkerDatabase({
    locks: options.locks ?? (() => tabs.locks),
    ...(options.initialSql !== undefined && { initialSql: options.initialSql }),
    ...(options.storageName !== undefined && { storageName: options.storageName }),
    ...(options.deleteStorage && { deleteStorage: options.deleteStorage }),
    createWorker: () => {
      const worker = createFakeWorker(options.create ?? (() => PGlite.create()));
      workers.push(worker);
      return worker;
    },
  });
  return { database, workers };
};

const lastRows = async (response: Promise<SqlResponse>) => {
  const value = await response;
  return "error" in value ? value.error : value.results.at(-1)?.rows;
};

const stopped = "DB の Web Worker が止まりました";

describe("createWorkerDatabase", () => {
  it("load か run を呼ぶまで、Web Worker を作らない", () => {
    const { database, workers } = setup();
    expect({ workers: workers.length, phase: database.phase.getSnapshot() }).toStrictEqual({
      workers: 0,
      phase: { kind: "idle" },
    });
  });

  it("初期データの SQL を入れてから、SQL を実行する", async () => {
    const { database } = setup({
      initialSql: "create table t (id int); insert into t values (7);",
    });
    expect(await lastRows(database.run("select id from t"))).toStrictEqual([[7]]);
  });

  it("読み込みの段階を、loading、seeding、ready の順に知らせる", async () => {
    const { database } = setup({ initialSql: "select 1" });
    const phases: string[] = [];
    database.phase.subscribe(() => phases.push(database.phase.getSnapshot().kind));
    await database.load();
    expect(phases).toStrictEqual(["loading", "seeding", "ready"]);
  });

  it("何度 load を呼んでも、Web Worker を 1 つだけ作る", async () => {
    const { database, workers } = setup();
    await Promise.all([database.load(), database.load(), database.run("select 1")]);
    expect(workers).toHaveLength(1);
  });

  it("初期データの SQL が失敗したときは、error を返し、段階を failed にし、Web Worker を捨てる", async () => {
    const { database, workers } = setup({ initialSql: "select * from missing" });
    const response = await database.run("select 1");
    const message = '初期データの SQL が失敗しました: relation "missing" does not exist';
    const error = { message, code: "42P01", position: 15 };
    expect({
      response,
      phase: database.phase.getSnapshot(),
      terminated: workers[0]?.terminated,
    }).toStrictEqual({
      response: { error, ms: 0 },
      phase: { kind: "failed", error },
      terminated: true,
    });
  });

  it("読み込みが失敗した後の run は、Web Worker を作り直す", async () => {
    const { database, workers } = setup({ initialSql: "select * from missing" });
    await database.run("select 1");
    await database.run("select 1");
    expect(workers).toHaveLength(2);
  });

  it("PGlite を読み込めないときは、error を返し、段階を failed にする", async () => {
    const { database } = setup({ create: () => Promise.reject(new Error("fetch failed")) });
    const response = await database.run("select 1");
    expect({ response, phase: database.phase.getSnapshot() }).toStrictEqual({
      response: { error: { message: "fetch failed" }, ms: 0 },
      phase: { kind: "failed", error: { message: "fetch failed" } },
    });
  });

  it("Web Worker を作れないときは、run が失敗せずに error を返す", async () => {
    const database = createWorkerDatabase({
      createWorker: () => {
        throw new Error("blocked by CSP");
      },
    });
    expect(await database.run("select 1")).toStrictEqual({
      error: { message: "blocked by CSP" },
      ms: 0,
    });
  });

  it("Web Worker が異常終了したときは、stopped にし、待っている run に error を返す", async () => {
    let release: () => void = () => {};
    const slow: Create = async () => {
      const pg = await PGlite.create();
      return {
        exec: async (...args: Parameters<PGlite["exec"]>) => {
          await new Promise<void>((resolve) => (release = resolve));
          return pg.exec(...args);
        },
        execProtocolRaw: (message: Uint8Array) => pg.execProtocolRaw(message),
        isInTransaction: () => pg.isInTransaction(),
      };
    };
    const { database, workers } = setup({ create: slow });
    await database.load();
    const waiting = database.run("select 1");
    await vi.waitFor(() => expect(workers[0]?.received).toHaveLength(2));
    workers[0]?.crash("out of memory");
    const reason = `${stopped}: out of memory`;
    expect({ response: await waiting, status: database.status.getSnapshot() }).toStrictEqual({
      response: { error: { message: reason }, ms: 0 },
      status: { kind: "stopped", reason },
    });
    release();
  });

  it("異常終了の後の run は、Web Worker を作り直し、初期の状態の DB で実行して ready に戻す", async () => {
    const { database, workers } = setup({ initialSql: "create table t (id int);" });
    await database.run("insert into t values (1)");
    workers[0]?.crash();
    const rows = await lastRows(database.run("select count(*)::int from t"));
    expect({ rows, workers: workers.length, status: database.status.getSnapshot() }).toStrictEqual({
      rows: [[0]],
      workers: 2,
      status: { kind: "ready" },
    });
  });

  it("捨てた Web Worker から遅れて届いた error では、作り直した Web Worker を捨てない", async () => {
    const { database, workers } = setup();
    await database.load();
    workers[0]?.crash();
    await database.load();
    workers[0]?.crash("late");
    expect(await lastRows(database.run("select 1"))).toStrictEqual([[1]]);
  });

  it("読み込みの途中で異常終了したときは、待っている run に error を返す", async () => {
    const { database, workers } = setup({ create: () => new Promise(() => {}) });
    const waiting = database.run("select 1");
    workers[0]?.crash("boom");
    expect(await waiting).toStrictEqual({ error: { message: `${stopped}: boom` }, ms: 0 });
  });

  it("読み込んだ直後に、run の前に異常終了したときは、error を返す", async () => {
    const { database, workers } = setup();
    await database.load();
    const waiting = database.run("select 1");
    workers[0]?.crash();
    expect(await waiting).toStrictEqual({ error: { message: stopped }, ms: 0 });
  });

  it.each([
    null,
    "ready",
    { type: "unknown" },
    { type: "init-failed" },
    { type: "response", id: 0 },
    { type: "response", id: 0, response: { ms: 1 } },
    { type: "response", response: { results: [], ms: 1 } },
    { type: "exchanged", id: 0, message: [1] },
    { type: "exchange-failed", id: 0, error: {} },
  ])(
    "形の違うメッセージ %j が届いたときは、stopped にし、待っている要求に error を返して、作り直す",
    async (data) => {
      const { database, workers } = setup({ create: () => new Promise(() => {}) });
      const waiting = database.run("select 1");
      const exchanging = database.exchange("1", QUERY_SELECT_7);
      workers[0]?.send(data);
      const reason = `${stopped}: 形の違うメッセージが届きました`;
      expect({
        run: await waiting,
        exchange: await exchanging,
        status: database.status.getSnapshot(),
        phase: database.phase.getSnapshot(),
        terminated: workers[0]?.terminated,
      }).toStrictEqual({
        run: { error: { message: reason }, ms: 0 },
        exchange: { error: { message: reason } },
        status: { kind: "stopped", reason },
        phase: { kind: "idle" },
        terminated: true,
      });
      void database.load();
      expect(workers).toHaveLength(2);
    },
  );

  it("読み込みの後に形の違うメッセージが届いたときは、送った run に error を返す", async () => {
    const { database, workers } = setup();
    await database.load();
    const [first] = workers;
    assert(first);
    const posted = vi.spyOn(first, "postMessage").mockImplementation(() => {});
    const waiting = database.run("select 1");
    await vi.waitFor(() => expect(posted).toHaveBeenCalledOnce());
    workers[0]?.send({ type: "unknown" });
    expect(await waiting).toStrictEqual({
      error: { message: `${stopped}: 形の違うメッセージが届きました` },
      ms: 0,
    });
    expect(await lastRows(database.run("select 1"))).toStrictEqual([[1]]);
  });

  it("購読を外すと、変化を知らせない", async () => {
    const { database } = setup();
    const onChange = vi.fn();
    database.phase.subscribe(onChange)();
    await database.load();
    expect(onChange).not.toHaveBeenCalled();
  });
});

const QUERY_SELECT_7 = new Uint8Array([
  0x51,
  0,
  0,
  0,
  13,
  ...new TextEncoder().encode("select 7\0"),
]);
const QUERY_BEGIN = new Uint8Array([0x51, 0, 0, 0, 10, ...new TextEncoder().encode("begin\0")]);

const lastStatus = async (response: ReturnType<WorkerSqlDatabase["exchange"]>) => {
  const value = await response;
  return "error" in value ? value.error : String.fromCharCode(value.message.at(-1) ?? 0);
};

describe("createWorkerDatabase のワイヤプロトコル", () => {
  it("exchange は、PGlite の応答のバイト列を返す", async () => {
    const { database } = setup();
    const response = await database.exchange("1", QUERY_SELECT_7);
    const text = "message" in response ? new TextDecoder().decode(response.message) : "";
    expect(text).toContain("7");
  });

  it("close で、切れた接続のトランザクションを取り消し、run を通す", async () => {
    const { database } = setup();
    expect(await lastStatus(database.exchange("1", QUERY_BEGIN))).toBe("T");
    database.close("1");
    expect(await lastRows(database.run("select 1"))).toStrictEqual([[1]]);
  });

  it.each([
    ["読み込みの途中", false],
    ["読み込んだ後", true],
  ])("%s に exchange の直後に close を呼んでも、exchange を先に送る", async (_, loaded) => {
    const { database, workers } = setup();
    if (loaded) await database.load();
    const response = database.exchange("1", QUERY_BEGIN);
    database.close("1");
    await response;
    await vi.waitFor(() => expect(workers[0]?.received.at(-1)?.type).toBe("close"));
    expect(workers[0]?.received.map((message) => message.type)).toStrictEqual([
      "init",
      "exchange",
      "close",
    ]);
    expect(await lastRows(database.run("select 1"))).toStrictEqual([[1]]);
  });

  it("Web Worker を作る前の close は、何もしない", () => {
    const { database, workers } = setup();
    database.close("1");
    expect(workers).toHaveLength(0);
  });

  it("読み込みが失敗したときは、exchange が error を返す", async () => {
    const { database } = setup({ create: () => Promise.reject(new Error("fetch failed")) });
    expect(await database.exchange("1", QUERY_SELECT_7)).toStrictEqual({
      error: { message: "fetch failed" },
    });
  });

  it("Web Worker が異常終了したときは、待っている exchange に error を返す", async () => {
    const { database, workers } = setup({ create: () => new Promise(() => {}) });
    const waiting = database.exchange("1", QUERY_SELECT_7);
    workers[0]?.crash();
    expect(await waiting).toStrictEqual({ error: { message: stopped } });
  });

  it("読み込んだ直後に、exchange の前に異常終了したときは、error を返す", async () => {
    const { database, workers } = setup();
    await database.load();
    const waiting = database.exchange("1", QUERY_SELECT_7);
    workers[0]?.crash();
    expect(await waiting).toStrictEqual({ error: { message: stopped } });
  });
});

describe("createWorkerDatabase の保存", () => {
  it("storageName を、init で Web Worker に渡す", async () => {
    const { database, workers } = setup({ storageName: "node/abc" });
    await database.load();
    expect(workers[0]?.received[0]).toStrictEqual({ type: "init", dataDir: "node/abc" });
  });

  it("clear は、Web Worker を終了し、保存した DB を消し、次の run で作り直す", async () => {
    const deleteStorage = vi.fn(async () => undefined);
    const { database, workers } = setup({
      storageName: "node/abc",
      deleteStorage,
      initialSql: "create table t (id int);",
    });
    await database.run("insert into t values (1)");
    await database.clear();
    const cleared = {
      terminated: workers[0]?.terminated,
      phase: database.phase.getSnapshot(),
      deleted: deleteStorage.mock.calls,
    };
    const rows = await lastRows(database.run("select count(*)::int from t"));
    expect({ ...cleared, rows, workers: workers.length }).toStrictEqual({
      terminated: true,
      phase: { kind: "idle" },
      deleted: [["node/abc"]],
      rows: [[0]],
      workers: 2,
    });
  });

  it("clear は、読み込みを待っている run に error を返す", async () => {
    const { database } = setup({ create: () => new Promise(() => {}) });
    const waiting = database.run("select 1");
    await database.clear();
    expect(await waiting).toStrictEqual({
      error: { message: "DB を初期の状態に戻しました" },
      ms: 0,
    });
  });

  it("storageName が無いときの clear は、消す処理を呼ばない", async () => {
    const deleteStorage = vi.fn(async () => undefined);
    const { database } = setup({ deleteStorage });
    await database.clear();
    expect(deleteStorage).not.toHaveBeenCalled();
  });
});

const IN_USE = "DB は別のタブで使っています。別のタブを閉じてから、もう一度実行してください。";

describe("createWorkerDatabase のロック", () => {
  const name = databaseLockName("node/abc");
  /** ほかのタブがロックを持つ状態の DB を作る。 */
  const occupied = (deleteStorage?: () => Promise<void>) => {
    const tabs = createFakeLocks();
    tabs.held.add(name);
    return {
      ...setup({
        storageName: "node/abc",
        locks: () => tabs.locks,
        ...(deleteStorage && { deleteStorage }),
      }),
      release: () => tabs.held.delete(name),
    };
  };

  it("ロックを取れないときは、Web Worker を作らずに理由を返し、status を in-use にする", async () => {
    const { database, workers } = occupied();
    const response = await database.run("select 1");
    expect({
      response,
      workers: workers.length,
      status: database.status.getSnapshot(),
      phase: database.phase.getSnapshot(),
    }).toStrictEqual({
      response: { error: { message: IN_USE }, ms: 0 },
      workers: 0,
      status: { kind: "in-use" },
      phase: { kind: "idle" },
    });
  });

  it("ほかのタブがロックを返した後の要求は、取り直して実行する", async () => {
    const { database, release } = occupied();
    await database.run("select 1");
    release();
    expect({
      rows: await lastRows(database.run("select 1")),
      status: database.status.getSnapshot(),
    }).toStrictEqual({ rows: [[1]], status: { kind: "ready" } });
  });

  it("ロックを取れないときの clear は失敗し、Web Worker も保存した DB も変えない", async () => {
    const deleteStorage = vi.fn(async () => undefined);
    const { database, workers } = occupied(deleteStorage);
    await expect(database.clear()).rejects.toThrow(IN_USE);
    expect({ workers: workers.length, deleted: deleteStorage.mock.calls }).toStrictEqual({
      workers: 0,
      deleted: [],
    });
  });

  it.each([
    [
      "Web Worker の停止",
      "select 1",
      "stopped",
      async ({ database, workers }: ReturnType<typeof setup>) => {
        await database.load();
        workers[0]?.crash();
      },
    ],
    [
      "読み込みの失敗",
      "select * from missing",
      "ready",
      async ({ database }: ReturnType<typeof setup>) => {
        await database.load();
      },
    ],
  ])("%sの後も、ロックを持つ", async (_, initialSql, status, fail) => {
    const tabs = createFakeLocks();
    const opened = setup({ storageName: "node/abc", locks: () => tabs.locks, initialSql });
    await fail(opened);
    expect({
      status: opened.database.status.getSnapshot().kind,
      held: [...tabs.held],
    }).toStrictEqual({ status, held: [name] });
  });

  it("clear がロックを待つ間に来た run は error で終わり、Web Worker は次の run で作る", async () => {
    const { database, workers } = setup({ storageName: "node/abc" });
    const clearing = database.clear();
    const waiting = database.run("select 1");
    await clearing;
    const discarded = { response: await waiting, workers: workers.length };
    await database.run("select 1");
    expect({ ...discarded, next: workers.length }).toStrictEqual({
      response: { error: { message: "DB を初期の状態に戻しました" }, ms: 0 },
      workers: 0,
      next: 1,
    });
  });

  it("ロックを取った後の処理を待ってから、Web Worker を 1 つだけ作る", async () => {
    const { database, workers } = setup({ storageName: "node/abc" });
    const created: number[] = [];
    database.onClaim(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      created.push(workers.length);
    });
    await Promise.all([database.load(), database.load()]);
    expect({ created, workers: workers.length }).toStrictEqual({ created: [0], workers: 1 });
  });

  it.each([
    ["Web Locks が無い", () => undefined],
    [
      "ロックの要求が失敗する",
      (): LockManagerLike => ({ request: () => Promise.reject(new Error("SecurityError")) }),
    ],
  ])("%sときは、ロック無しで開き、失敗を console.error に残す", async (_, locks) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { database } = setup({ storageName: "node/abc", locks });
    expect(await lastRows(database.run("select 1"))).toStrictEqual([[1]]);
    expect(logged).toHaveBeenCalledTimes(1);
    logged.mockRestore();
  });

  it("保存しない DB は、ロックを要求しない", async () => {
    const locks = vi.fn(() => undefined);
    const { database } = setup({ locks });
    await database.load();
    expect(locks).not.toHaveBeenCalled();
  });
});
