import { PGlite } from "@electric-sql/pglite";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SqlResponse } from "../index";
import { createInProcessTabs } from "../testing";
import { type WorkerLike, createWorkerDatabase } from "./database";
import { type FromWorker, type ToWorker, createHandler } from "./handler";
import { databaseLockName } from "./lock";

type Database = Pick<PGlite, "exec" | "execProtocolRaw" | "isInTransaction" | "close">;

const NAME = databaseLockName("node/abc");
const IN_USE = "DB は別のタブで使っています。この画面の「このタブで使う」を押してください。";

/** タブが共有する保存先の代わり。閉じても中身を残す。 */
const sharedDatabase = (pg: PGlite): Database => ({
  exec: (...args) => pg.exec(...args),
  execProtocolRaw: (message) => pg.execProtocolRaw(message),
  isInTransaction: () => pg.isInTransaction(),
  close: async () => undefined,
});

/** SQL の slow の実行を、release を呼ぶまで終えない DB。 */
function gatedDatabase() {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const started = vi.fn();
  const database: Database = {
    exec: async (sql) => {
      if (sql === "slow") {
        started();
        await gate;
      }
      return [];
    },
    execProtocolRaw: async () => new Uint8Array(),
    isInTransaction: () => false,
    close: async () => undefined,
  };
  return { database, started, release };
}

/** 同じ Web Locks と合図を使うタブを 1 つ開く。 */
function openTab(
  tabs: ReturnType<typeof createInProcessTabs>,
  database: Database | Promise<Database>,
  deleteStorage?: () => Promise<void>,
) {
  const workers: { terminated: boolean; crash: () => void }[] = [];
  const tab = createWorkerDatabase({
    storageName: "node/abc",
    locks: () => tabs.locks,
    channel: tabs.channel,
    ...(deleteStorage && { deleteStorage }),
    createWorker: (): WorkerLike => {
      const events = new EventTarget();
      const worker = { terminated: false, crash: () => events.dispatchEvent(new Event("error")) };
      const handle = createHandler(
        async () => database,
        (message: FromWorker) => {
          if (!worker.terminated)
            events.dispatchEvent(new MessageEvent("message", { data: message }));
        },
      );
      workers.push(worker);
      return {
        addEventListener: (type, listener) => events.addEventListener(type, listener),
        postMessage: (message: ToWorker) => void handle(message),
        terminate: () => {
          worker.terminated = true;
        },
      };
    },
  });
  return { database: tab, workers };
}

const lastRows = async (response: Promise<SqlResponse>) => {
  const value = await response;
  return "error" in value ? value.error : value.results.at(-1)?.rows;
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

afterEach(() => {
  vi.useRealTimers();
});

describe("createWorkerDatabase の takeOver", () => {
  it("先のタブは DB を閉じて switched になり、後のタブは確定した行を読む", async () => {
    const pg = await PGlite.create();
    await pg.exec("create table t (id int)");
    const tabs = createInProcessTabs();
    const first = openTab(tabs, sharedDatabase(pg));
    const second = openTab(tabs, sharedDatabase(pg));
    await first.database.run("insert into t values (1)");
    await first.database.run("begin; insert into t values (2)");
    const taken = await second.database.takeOver();
    expect({
      taken,
      rows: await lastRows(second.database.run("select id from t")),
      first: first.database.status.getSnapshot(),
      claimed: first.database.claimed(),
      terminated: first.workers[0]?.terminated,
      phase: first.database.phase.getSnapshot(),
    }).toStrictEqual({
      taken: true,
      rows: [[1]],
      first: { kind: "switched" },
      claimed: false,
      terminated: true,
      phase: { kind: "idle" },
    });
  });

  it("切り替えられたタブの要求は switched のまま断り、takeOver で取り返す", async () => {
    const pg = await PGlite.create();
    await pg.exec("create table t (id int)");
    const tabs = createInProcessTabs();
    const first = openTab(tabs, sharedDatabase(pg));
    const second = openTab(tabs, sharedDatabase(pg));
    await first.database.load();
    await second.database.takeOver();
    await second.database.run("insert into t values (2)");
    const refused = await first.database.run("select 1");
    const status = first.database.status.getSnapshot();
    await first.database.takeOver();
    expect({
      refused,
      status,
      rows: await lastRows(first.database.run("select id from t")),
      first: first.database.status.getSnapshot(),
      second: second.database.status.getSnapshot(),
    }).toStrictEqual({
      refused: { error: { message: IN_USE }, ms: 0 },
      status: { kind: "switched" },
      rows: [[2]],
      first: { kind: "ready" },
      second: { kind: "switched" },
    });
  });

  it("先のタブがロックを返した後は、切り替えられたタブは次に取り直して ready になる", async () => {
    const pg = await PGlite.create();
    const tabs = createInProcessTabs();
    const first = openTab(tabs, sharedDatabase(pg));
    await first.database.load();
    const other = openTab(tabs, sharedDatabase(pg));
    await other.database.takeOver();
    tabs.held.delete(NAME);
    expect({
      refused: await first.database.claim(),
      status: first.database.status.getSnapshot(),
    }).toStrictEqual({ refused: undefined, status: { kind: "ready" } });
  });

  it("実行中の SQL の終わりを待ってから、ロックを返す", async () => {
    const tabs = createInProcessTabs();
    const slow = gatedDatabase();
    const first = openTab(tabs, slow.database);
    const second = openTab(tabs, gatedDatabase().database);
    const running = first.database.run("slow");
    await vi.waitFor(() => expect(slow.started).toHaveBeenCalled());
    let taken = false;
    const taking = second.database.takeOver().then((value) => (taken = value));
    await settle();
    const during = { taken, terminated: first.workers[0]?.terminated };
    slow.release();
    await taking;
    const response = await running;
    expect({
      during,
      taken,
      error: "error" in response,
      status: first.database.status.getSnapshot(),
    }).toStrictEqual({
      during: { taken: false, terminated: false },
      taken: true,
      error: false,
      status: { kind: "switched" },
    });
  });

  it("終わらない SQL は 3 秒で Web Worker を終了し、error を返す", async () => {
    vi.useFakeTimers();
    const tabs = createInProcessTabs();
    const first = openTab(tabs, gatedDatabase().database);
    const second = openTab(tabs, gatedDatabase().database);
    await first.database.load();
    const running = first.database.run("slow");
    await vi.advanceTimersByTimeAsync(0);
    const taking = second.database.takeOver();
    await vi.advanceTimersByTimeAsync(2999);
    const before = first.workers[0]?.terminated;
    await vi.advanceTimersByTimeAsync(1);
    expect({
      before,
      after: first.workers[0]?.terminated,
      response: await running,
      taken: await taking,
    }).toStrictEqual({
      before: false,
      after: true,
      response: { error: { message: IN_USE }, ms: 0 },
      taken: true,
    });
    expect(first.database.status.getSnapshot()).toStrictEqual({
      kind: "switched",
      interrupted: true,
    });
  });

  it("終わらないワイヤプロトコルの要求を止めたときも、interrupted にする", async () => {
    vi.useFakeTimers();
    const tabs = createInProcessTabs();
    const stuck: Database = {
      ...gatedDatabase().database,
      execProtocolRaw: () => new Promise<Uint8Array>(() => undefined),
    };
    const first = openTab(tabs, stuck);
    const second = openTab(tabs, gatedDatabase().database);
    await first.database.load();
    const exchanging = first.database.exchange("node", new Uint8Array([0]));
    await vi.advanceTimersByTimeAsync(0);
    const taking = second.database.takeOver();
    await vi.advanceTimersByTimeAsync(3000);
    await Promise.all([exchanging, taking]);
    expect(first.database.status.getSnapshot()).toStrictEqual({
      kind: "switched",
      interrupted: true,
    });
  });

  it("実行中の SQL が無く、閉じるのだけが終わらないときは、interrupted にしない", async () => {
    vi.useFakeTimers();
    const tabs = createInProcessTabs();
    const stuck: Database = {
      ...gatedDatabase().database,
      close: () => new Promise<void>(() => undefined),
    };
    const first = openTab(tabs, stuck);
    const second = openTab(tabs, gatedDatabase().database);
    await first.database.load();
    const taking = second.database.takeOver();
    await vi.advanceTimersByTimeAsync(3000);
    await taking;
    expect(first.database.status.getSnapshot()).toStrictEqual({ kind: "switched" });
  });

  it("期限の過ぎた合図では、DB を閉じない", async () => {
    const tabs = createInProcessTabs();
    const first = openTab(tabs, gatedDatabase().database);
    await first.database.load();
    tabs.channel(NAME).postMessage({ type: "release", deadline: Date.now() - 1 });
    await settle();
    expect({
      status: first.database.status.getSnapshot(),
      claimed: first.database.claimed(),
      terminated: first.workers[0]?.terminated,
    }).toStrictEqual({ status: { kind: "ready" }, claimed: true, terminated: false });
  });

  it("期限までの残りが 3 秒より短い合図では、DB を閉じない", async () => {
    const tabs = createInProcessTabs();
    const first = openTab(tabs, gatedDatabase().database);
    await first.database.load();
    tabs.channel(NAME).postMessage({ type: "release", deadline: Date.now() + 2999 });
    await settle();
    expect({
      status: first.database.status.getSnapshot(),
      claimed: first.database.claimed(),
      terminated: first.workers[0]?.terminated,
    }).toStrictEqual({ status: { kind: "ready" }, claimed: true, terminated: false });
  });

  it("5 秒で応答が無いときは、ロックを奪わず、Web Worker も status も変えずに false を返す", async () => {
    vi.useFakeTimers();
    const tabs = createInProcessTabs();
    tabs.held.add(NAME);
    const deleteStorage = vi.fn(async () => undefined);
    const tab = openTab(tabs, gatedDatabase().database, deleteStorage);
    await tab.database.run("select 1");
    let result: boolean | undefined;
    void tab.database.takeOver().then((value) => (result = value));
    await vi.advanceTimersByTimeAsync(4999);
    const before = result;
    await vi.advanceTimersByTimeAsync(1);
    expect({
      before,
      result,
      status: tab.database.status.getSnapshot(),
      claimed: tab.database.claimed(),
      workers: tab.workers.length,
      held: tabs.held.has(NAME),
      deleted: deleteStorage.mock.calls,
    }).toStrictEqual({
      before: undefined,
      result: false,
      status: { kind: "in-use" },
      claimed: false,
      workers: 0,
      held: true,
      deleted: [],
    });
  });

  it("削除の途中で合図が届いたときは、削除の後にロックを返す", async () => {
    const tabs = createInProcessTabs();
    let deleted: () => void = () => undefined;
    const first = openTab(
      tabs,
      gatedDatabase().database,
      () => new Promise<void>((resolve) => (deleted = resolve)),
    );
    const second = openTab(tabs, gatedDatabase().database);
    await first.database.load();
    const clearing = first.database.clear();
    let taken = false;
    const taking = second.database.takeOver().then((value) => (taken = value));
    await settle();
    const during = taken;
    deleted();
    await Promise.all([clearing, taking]);
    expect({ during, taken }).toStrictEqual({ during: false, taken: true });
  });

  it("DB を渡す途中で Web Worker が止まっても、switched にする", async () => {
    const tabs = createInProcessTabs();
    const slow = gatedDatabase();
    const first = openTab(tabs, slow.database);
    const second = openTab(tabs, gatedDatabase().database);
    void first.database.run("slow");
    await vi.waitFor(() => expect(slow.started).toHaveBeenCalled());
    const taking = second.database.takeOver();
    await settle();
    first.workers[0]?.crash();
    await taking;
    expect(first.database.status.getSnapshot()).toStrictEqual({ kind: "switched" });
  });

  it("切り替えている間に来た要求は、取れた後に実行する", async () => {
    const pg = await PGlite.create();
    await pg.exec("create table t (id int)");
    const tabs = createInProcessTabs();
    const first = openTab(tabs, sharedDatabase(pg));
    const second = openTab(tabs, sharedDatabase(pg));
    await first.database.load();
    const taking = second.database.takeOver();
    const inserted = second.database.run("insert into t values (1) returning id");
    expect({ taken: await taking, rows: await lastRows(inserted) }).toStrictEqual({
      taken: true,
      rows: [[1]],
    });
  });

  it("切り替えている間に来た要求は、取れないと断る", async () => {
    vi.useFakeTimers();
    const tabs = createInProcessTabs();
    tabs.held.add(NAME);
    const tab = openTab(tabs, gatedDatabase().database);
    void tab.database.takeOver();
    let refused: unknown;
    void tab.database.claim().then((value) => (refused = value));
    await vi.advanceTimersByTimeAsync(4999);
    const before = refused;
    await vi.advanceTimersByTimeAsync(1);
    expect({ before, refused, workers: tab.workers.length }).toStrictEqual({
      before: undefined,
      refused: { message: IN_USE },
      workers: 0,
    });
  });

  it("DB を渡す途中の claim と run は、渡し終わりを待たずに断り、Web Worker を作らない", async () => {
    const tabs = createInProcessTabs();
    const slow = gatedDatabase();
    const first = openTab(tabs, slow.database);
    const second = openTab(tabs, gatedDatabase().database);
    void first.database.run("slow");
    await vi.waitFor(() => expect(slow.started).toHaveBeenCalled());
    const taking = second.database.takeOver();
    await settle();
    let run: unknown;
    let claim: unknown;
    void first.database.run("select 1").then((value) => (run = value));
    void first.database.claim().then((value) => (claim = value));
    await settle();
    const during = { run, claim, workers: first.workers.length };
    slow.release();
    await taking;
    expect(during).toStrictEqual({
      run: { error: { message: IN_USE }, ms: 0 },
      claim: { message: IN_USE },
      workers: 1,
    });
  });

  it("渡している途中のタブの takeOver は、渡し終えた後に取り返す", async () => {
    const tabs = createInProcessTabs();
    const slow = gatedDatabase();
    const first = openTab(tabs, slow.database);
    const second = openTab(tabs, gatedDatabase().database);
    void first.database.run("slow");
    await vi.waitFor(() => expect(slow.started).toHaveBeenCalled());
    const taking = second.database.takeOver();
    await settle();
    const back = first.database.takeOver();
    slow.release();
    expect({
      taking: await taking,
      back: await back,
      first: first.database.status.getSnapshot(),
      second: second.database.status.getSnapshot(),
    }).toStrictEqual({
      taking: true,
      back: true,
      first: { kind: "ready" },
      second: { kind: "switched" },
    });
  });

  it("DB の読み込みの途中で渡したタブは、読み込みが終わっても switched のままにする", async () => {
    const tabs = createInProcessTabs();
    let loaded: (database: Database) => void = () => undefined;
    const first = openTab(tabs, new Promise<Database>((resolve) => (loaded = resolve)));
    const second = openTab(tabs, gatedDatabase().database);
    await first.database.claim();
    const loading = first.database.load();
    const taking = second.database.takeOver();
    await settle();
    const seen: string[] = [];
    first.database.status.subscribe(() => seen.push(first.database.status.getSnapshot().kind));
    loaded(gatedDatabase().database);
    await Promise.all([loading, taking]);
    expect({ seen, status: first.database.status.getSnapshot() }).toStrictEqual({
      seen: [],
      status: { kind: "switched" },
    });
  });

  it("Web Locks が無いときの takeOver は、合図を送らずに取る", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const channel = vi.fn(createInProcessTabs().channel);
    const database = createWorkerDatabase({
      storageName: "node/abc",
      locks: () => undefined,
      channel,
      createWorker: () => {
        throw new Error("使わない");
      },
    });
    expect({
      taken: await database.takeOver(),
      claimed: database.claimed(),
      channels: channel.mock.calls,
    }).toStrictEqual({ taken: true, claimed: true, channels: [] });
    error.mockRestore();
  });

  it("合図の送り口が無いタブは、空いているロックを takeOver で取る", async () => {
    const tabs = createInProcessTabs();
    const database = createWorkerDatabase({
      storageName: "node/abc",
      locks: () => tabs.locks,
      channel: () => undefined,
      createWorker: () => {
        throw new Error("使わない");
      },
    });
    expect({ taken: await database.takeOver(), held: tabs.held.has(NAME) }).toStrictEqual({
      taken: true,
      held: true,
    });
  });

  it("保存しない DB は、ロックを要求せずに true を返す", async () => {
    const locks = vi.fn(() => undefined);
    const database = createWorkerDatabase({
      createWorker: () => {
        throw new Error("使わない");
      },
      locks,
    });
    expect({ taken: await database.takeOver(), requested: locks.mock.calls }).toStrictEqual({
      taken: true,
      requested: [],
    });
  });
});
