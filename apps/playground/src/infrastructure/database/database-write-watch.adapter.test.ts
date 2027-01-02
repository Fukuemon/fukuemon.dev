import { createInProcessDatabase, wireMessage as wire } from "@fukuemon/sql-runtime/testing";
import { describe, expect, it, vi } from "vitest";

import {
  type DatabaseWrittenMark,
  createDatabaseWrittenMark,
} from "../persistence/database-written-mark";
import { fakeStorage } from "../../shared/lib/fake-storage.logic";
import { createStore } from "../../shared/store/store";
import { failingClear } from "./fake-reset-scenarios.adapter";
import { watchDatabaseWrites } from "./database-write-watch.adapter";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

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
const DB_BOOT_TIMEOUT_MS = 20_000;

/** 応答の後に非同期で進む判定を、終わるまで進める。 */
const settle = () => new Promise((resolve) => setTimeout(resolve, 100));

/** 保存する DB の、前に書き換えていない印の偽物。 */
const savedMark = (): DatabaseWrittenMark => ({
  prior: createStore(false),
  beforeRequest: () => undefined,
  written: () => undefined,
  unchanged: () => undefined,
  reset: () => undefined,
  reread: async () => undefined,
});

const watch = (initialSql = SCHEMA, mark: DatabaseWrittenMark | null = savedMark()) => {
  const fake = createInProcessDatabase({ initialSql, storageName: "node/test" });
  const database = watchDatabaseWrites(fake.database, mark ?? undefined);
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

describe.each(["SQL のペイン", "Node のコード"] as const)(
  "%s",
  { timeout: DB_BOOT_TIMEOUT_MS },
  (path) => {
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
      expect(await send("begin", INSERT, "rollback")).toStrictEqual({
        written: false,
        open: false,
      });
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

    it("保存しない DB は、未確定のトランザクションの途中で停止しても、書き換えた扱いにしない", async () => {
      const { connect, paths, stop, state } = watch(SCHEMA, null);
      await connect("1");
      await paths[path]("begin");
      await paths[path](INSERT);
      await settle();
      stop();
      expect(await state()).toStrictEqual({ written: false, open: false });
    });

    it("保存しない DB は、停止の前の書き換えた扱いを、停止の後も残す", async () => {
      const { connect, paths, stop, written } = watch(SCHEMA, null);
      await connect("1");
      await paths[path](INSERT);
      await settle();
      stop();
      expect(await written()).toBe(true);
    });

    it("判定が済んだ後の停止は、書き換えた扱いにしない", async () => {
      const { send, stop, state } = await start();
      await send("select 1");
      stop();
      expect(await state()).toStrictEqual({ written: false, open: false });
    });
  },
);

describe("Node の無名の準備済み文", { timeout: DB_BOOT_TIMEOUT_MS }, () => {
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

describe("停止と接続をまたぐ扱い", { timeout: DB_BOOT_TIMEOUT_MS }, () => {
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

  it.each([INSERT, "select 1"])(
    "保存しない DB は、%s の応答の前に停止しても、書き換えた扱いにしない",
    async (sql) => {
      const { database, connect, hold, stop, written } = watch(SCHEMA, null);
      await connect();
      hold();
      void database.run(sql);
      await settle();
      stop();
      expect(await written()).toBe(false);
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

describe("clear と遅い応答", { timeout: DB_BOOT_TIMEOUT_MS }, () => {
  it.each([
    ["保存しない DB", null, false],
    ["保存する DB", savedMark(), true],
  ])("%s の clear が失敗した後、判定の前の要求の扱いを決める", async (_, mark, written) => {
    const fake = createInProcessDatabase({ initialSql: SCHEMA, storageName: "node/test" });
    const database = watchDatabaseWrites(failingClear(fake), mark ?? undefined);
    await database.load();
    fake.hold();
    void database.run(INSERT);
    await settle();
    await expect(database.clear()).rejects.toThrow("消せない");
    expect({
      unjudged: database.unjudged(),
      written: database.databaseWritten.getSnapshot(),
    }).toStrictEqual({ unjudged: written, written });
  });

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

  it("保存しない DB は、判定の前の clear が失敗しても、書き換えた扱いにしない", async () => {
    const { database, connect, hold, failNextDelete, written } = watch(SCHEMA, null);
    await connect();
    hold();
    void database.run(INSERT);
    await settle();
    failNextDelete();
    await expect(database.clear()).rejects.toThrow();
    expect(await written()).toBe(false);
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

/** localStorage と IndexedDB の一覧の偽物。印は、同じ fakes から作り直して読み直す。 */
const fakeBrowser = () => {
  const values = new Map<string, string>();
  const names: string[] = [];
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
  const open = (databases = async () => names.map((name) => ({ name }))) =>
    createDatabaseWrittenMark("node/test", { storage: () => storage, databases });
  return { values, names, storage, open };
};

const KEY = "fukuemon-playground:database-written:node/test";
const CLEAN_KEY = "fukuemon-playground:database-clean:node/test";

/** 読み込み直しの前の画面。DB を作ると、IndexedDB の一覧に名前が入る。 */
const visit = async (browser: ReturnType<typeof fakeBrowser>) => {
  const fake = createInProcessDatabase({ initialSql: SCHEMA, storageName: "node/test" });
  const database = watchDatabaseWrites(fake.database, browser.open());
  await settle();
  const load = async () => {
    await database.load();
    browser.names.push("/pglite/node/test");
    await settle();
  };
  const run = async (sql: string) => {
    await database.run(sql);
    await settle();
  };
  return { ...fake, database, load, run };
};

/** 読み込み直した直後の、確認を出すかの値。 */
const reopened = async (browser: ReturnType<typeof fakeBrowser>) =>
  (await visit(browser)).database.databaseWritten.getSnapshot();

describe("読み込み直した後の書き換えた扱い", () => {
  it("初めて作った DB は、書き換えた扱いにしない", { timeout: DB_BOOT_TIMEOUT_MS }, async () => {
    const browser = fakeBrowser();
    const { database, load } = await visit(browser);
    await load();
    expect({
      now: database.databaseWritten.getSnapshot(),
      reopened: await reopened(browser),
    }).toStrictEqual({ now: false, reopened: false });
  });

  it("読むだけの実行は、書き換えた扱いにしない", { timeout: DB_BOOT_TIMEOUT_MS }, async () => {
    const browser = fakeBrowser();
    const { load, run } = await visit(browser);
    await load();
    await run("select 1");
    expect(await reopened(browser)).toBe(false);
  });

  it("書き換えた印があると、書き換えた扱いにする", { timeout: DB_BOOT_TIMEOUT_MS }, async () => {
    const browser = fakeBrowser();
    const { run } = await visit(browser);
    await run(INSERT);
    expect({ mark: browser.values.get(KEY), reopened: await reopened(browser) }).toStrictEqual({
      mark: "written",
      reopened: true,
    });
  });

  it(
    "印が無く DB だけが残っているときは、書き換えた扱いにし、読むだけの実行で clean にしない",
    { timeout: DB_BOOT_TIMEOUT_MS },
    async () => {
      const browser = fakeBrowser();
      const fake = createInProcessDatabase({ initialSql: SCHEMA, storageName: "node/test" });
      browser.names.push("/pglite/node/test");
      // constraint: 作った DB を開き直すと初期データの SQL が流れないので、印の無い残った DB を再現できる
      await fake.database.load();
      fake.stop();
      const database = watchDatabaseWrites(fake.database, browser.open());
      await settle();
      await database.run("select 1");
      await settle();
      expect({
        now: database.databaseWritten.getSnapshot(),
        marks: [...browser.values.keys()],
      }).toStrictEqual({ now: true, marks: [] });
    },
  );

  it(
    "応答の前は clean を消しておき、終わると書き換えた扱いになる",
    { timeout: DB_BOOT_TIMEOUT_MS },
    async () => {
      const browser = fakeBrowser();
      const { database, hold, load } = await visit(browser);
      await load();
      hold();
      void database.run("select 1");
      await settle();
      expect({
        mark: browser.values.get(CLEAN_KEY),
        reopened: await reopened(browser),
      }).toStrictEqual({ mark: undefined, reopened: true });
    },
  );

  it("初期の状態に戻すと、書き換えた扱いにしない", { timeout: DB_BOOT_TIMEOUT_MS }, async () => {
    const browser = fakeBrowser();
    const { database, run } = await visit(browser);
    await run(INSERT);
    await database.clear();
    browser.names.length = 0;
    expect({
      now: database.databaseWritten.getSnapshot(),
      reopened: await reopened(browser),
    }).toStrictEqual({ now: false, reopened: false });
  });

  it(
    "初期の状態に戻せなかったときは、書き換えた印を残す",
    { timeout: DB_BOOT_TIMEOUT_MS },
    async () => {
      const browser = fakeBrowser();
      const { database, failNextDelete, run } = await visit(browser);
      await run(INSERT);
      failNextDelete();
      await expect(database.clear()).rejects.toThrow();
      expect(await reopened(browser)).toBe(true);
    },
  );

  it(
    "別のタブが書いた written を、clean で上書きしない",
    { timeout: DB_BOOT_TIMEOUT_MS },
    async () => {
      const browser = fakeBrowser();
      const first = await visit(browser);
      await first.load();
      const second = await visit(browser);
      await second.load();
      await first.run(INSERT);
      await second.run("select 1");
      expect({
        mark: browser.values.get(KEY),
        second: second.database.databaseWritten.getSnapshot(),
      }).toStrictEqual({ mark: "written", second: true });
    },
  );

  it("DB の一覧が分かるまでと、一覧を読めないときは、書き換えた扱いにする", async () => {
    const browser = fakeBrowser();
    const pending = browser.open(() => new Promise(() => undefined));
    const failed = browser.open(async () => Promise.reject(new Error("読めない")));
    await settle();
    expect([pending.prior.getSnapshot(), failed.prior.getSnapshot()]).toStrictEqual([true, true]);
  });

  it("localStorage を読み書きできないときは、書き換えた扱いにする", async () => {
    const mark = createDatabaseWrittenMark("node/test", {
      storage: () => {
        throw new Error("使えない");
      },
    });
    mark.unchanged();
    expect(mark.prior.getSnapshot()).toBe(true);
  });

  /** タブ B が localStorage を変える直前に、タブ A が written を書く。 */
  const interleave = async (operation: "setItem" | "removeItem") => {
    const browser = fakeBrowser();
    const tabA = browser.open();
    let interrupted = false;
    const tabB = createDatabaseWrittenMark("node/test", {
      storage: () => ({
        ...browser.storage,
        [operation]: (key: string, value: string) => {
          interrupted = true;
          tabA.written();
          browser.storage[operation](key, value);
        },
      }),
      databases: async () => [],
    });
    await settle();
    return { browser, tabB, interrupted: () => interrupted };
  };

  it("別のタブが clean を書く直前に書いた written を、失わない", async () => {
    const { browser, tabB } = await interleave("setItem");
    tabB.unchanged();
    browser.names.push("/pglite/node/test");
    expect(await reopened(browser)).toBe(true);
  });

  it("別のタブが clean を消す直前に書いた written を、失わない", async () => {
    const { browser, tabB, interrupted } = await interleave("removeItem");
    tabB.unchanged();
    tabB.beforeRequest();
    expect({ interrupted: interrupted(), written: browser.values.get(KEY) }).toStrictEqual({
      interrupted: true,
      written: "written",
    });
  });

  it.each([
    ["一覧に DB がある", async () => [{ name: "/pglite/node/test" }]],
    ["一覧を読めない", async () => Promise.reject(new Error("読めない"))],
  ])(
    "印が無く%sときは、初期データの SQL を流す読み込みの後も書き換えた扱いにする",
    { timeout: DB_BOOT_TIMEOUT_MS },
    async (_label, databases) => {
      const browser = fakeBrowser();
      const fake = createInProcessDatabase({ initialSql: SCHEMA, storageName: "node/test" });
      const database = watchDatabaseWrites(fake.database, browser.open(databases));
      await settle();
      await database.load();
      await settle();
      expect(database.databaseWritten.getSnapshot()).toBe(true);
    },
  );
});

describe("ほかのタブが DB を使っているとき", { timeout: DB_BOOT_TIMEOUT_MS }, () => {
  const occupied = () => {
    const mark = { ...savedMark(), beforeRequest: vi.fn(), written: vi.fn() };
    const watched = watch(SCHEMA, mark);
    return { ...watched, mark, release: watched.useElsewhere() };
  };

  it.each(["SQL のペイン", "Node のコード"] as const)(
    "%sの断った要求の後も、書き換えと数えず、印を書き換えない",
    async (path) => {
      const { database, paths, state, mark } = occupied();
      const response = await paths[path](INSERT);
      expect({
        error: "error" in response,
        ...(await state()),
        unjudged: database.unjudged(),
        marked: mark.beforeRequest.mock.calls.length + mark.written.mock.calls.length,
      }).toStrictEqual({ error: true, written: false, open: false, unjudged: false, marked: 0 });
    },
  );

  it("ロックを待つ間に閉じた接続の要求は、DB に送らない", async () => {
    const { database, written } = watch();
    const response = database.exchange("1", query(INSERT));
    database.close("1");
    expect({ response: await response, written: await written() }).toStrictEqual({
      response: { error: { message: "接続が閉じました" } },
      written: false,
    });
  });

  it("ほかのタブが後から付けた印を、ロックを取った後に読み直す", async () => {
    const storage = fakeStorage();
    const deps = {
      storage: () => storage,
      databases: async () => [{ name: "/pglite/node/test" }],
    };
    storage.setItem("fukuemon-playground:database-clean:node/test", "clean");
    const { database, useElsewhere } = watch(SCHEMA, createDatabaseWrittenMark("node/test", deps));
    const release = useElsewhere();
    const before = database.databaseWritten.getSnapshot();
    createDatabaseWrittenMark("node/test", deps).written();
    release();
    await database.claim();
    expect({ before, after: database.databaseWritten.getSnapshot() }).toStrictEqual({
      before: false,
      after: true,
    });
  });
});

describe("別のタブに切り替えたとき", () => {
  it(
    "判定の済んだ読むだけの実行は、書き換えた扱いにせず、断った要求も数えない",
    { timeout: DB_BOOT_TIMEOUT_MS },
    async () => {
      const { database, paths, state, takeElsewhere } = watch();
      await database.run("select 1");
      await settle();
      await takeElsewhere();
      await paths["SQL のペイン"](INSERT);
      await paths["Node のコード"](INSERT);
      expect({
        ...(await state()),
        status: database.status.getSnapshot(),
        unjudged: database.unjudged(),
      }).toStrictEqual({
        written: false,
        open: false,
        status: { kind: "switched" },
        unjudged: false,
      });
    },
  );

  it(
    "開いたままのトランザクションがあるときは、停止と同じに書き換えた扱いにする",
    { timeout: DB_BOOT_TIMEOUT_MS },
    async () => {
      const { database, state, takeElsewhere } = watch();
      await database.run("begin; insert into t values (1)");
      await takeElsewhere();
      expect(await state()).toStrictEqual({ written: true, open: false });
    },
  );
});
