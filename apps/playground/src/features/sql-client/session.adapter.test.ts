import type { DatabaseStatus, SqlResponse } from "@fukuemon/sql-runtime";
import { type InProcessDatabase, createInProcessDatabase } from "@fukuemon/sql-runtime/testing";
import type { LoadPhase, WorkerSqlDatabase } from "@fukuemon/sql-runtime/worker";
import { describe, expect, it, vi } from "vitest";

import type { ProjectLoad } from "../../infrastructure/project/project";
import { createDatabaseWrittenMark } from "../../infrastructure/persistence/database-written-mark";
import type { Workspace } from "../../infrastructure/persistence/workspace";
import { createStore } from "../../shared/store/store";
import { type SqlPersistence, createSessionOpener, createSqlSession } from "./session.adapter";
import type { SqlRecord } from "./sql-record.logic";

const response: SqlResponse = { results: [], ms: 1 };

const DB_BOOT_TIMEOUT_MS = 20_000;

const project = {
  tool: "sql",
  version: "v1",
  files: { "seed.sql": "select 1;" },
  open: "seed.sql",
  initialSql: "create table t ();",
} as const;

const fakeDatabase = (run: WorkerSqlDatabase["run"] = async () => response): WorkerSqlDatabase => ({
  status: { subscribe: () => () => {}, getSnapshot: () => ({ kind: "ready" }) },
  phase: { subscribe: () => () => {}, getSnapshot: () => ({ kind: "idle" }) },
  load: vi.fn(async () => {}),
  run,
  exchange: async () => ({ message: new Uint8Array() }),
  close: () => undefined,
  claim: async () => undefined,
  claimed: () => true,
  takeOver: async () => true,
  onClaim: () => undefined,
  probe: async () => undefined,
  clear: async () => undefined,
});

const never = () => new Promise<SqlResponse>(() => {});

/** 書き換えを調べる probe にも run の結果で答える DB。値は、テキスト形式の行にする。 */
const probingDatabase = (run: WorkerSqlDatabase["run"]): WorkerSqlDatabase => ({
  ...fakeDatabase(run),
  claim: async () => undefined,
  claimed: () => true,
  onClaim: () => undefined,
  probe: async (sql) => {
    const result = await run(sql);
    const row = "results" in result ? result.results[0]?.rows[0] : undefined;
    return row?.map((value) => {
      if (value === null) return null;
      if (typeof value === "boolean") return value ? "t" : "f";
      return String(value);
    });
  },
});

describe("createSqlSession", () => {
  it("DB が停止すると、開いたままのトランザクションの記録を消し、戻っても新しい BEGIN まで消したままにする", async () => {
    const status = createStore<DatabaseStatus>({ kind: "ready" });
    const session = createSqlSession(project, () => ({
      ...fakeDatabase(async () => ({ ...response, inTransaction: true })),
      status,
    }));
    await session.execute("BEGIN");
    expect(session.inTransaction.getSnapshot()).toBe(true);
    status.set({ kind: "stopped", reason: "異常終了" });
    status.set({ kind: "ready" });
    expect(session.inTransaction.getSnapshot()).toBe(false);
    await session.execute("BEGIN");
    expect(session.inTransaction.getSnapshot()).toBe(true);
  });

  it("初期データの SQL で DB を作る", () => {
    const create = vi.fn(() => fakeDatabase());
    createSqlSession(project, create);
    expect(create.mock.calls).toStrictEqual([["create table t ();"]]);
  });

  it("open のファイルの名前と中身を、入力欄の初期値にする", () => {
    const session = createSqlSession(project, () => fakeDatabase());
    expect({ fileName: session.fileName, query: session.query.getSnapshot() }).toStrictEqual({
      fileName: "seed.sql",
      query: "select 1;",
    });
  });

  it("入力欄の SQL を変えると、購読を外すまで知らせる", () => {
    const session = createSqlSession(project, () => fakeDatabase());
    const onChange = vi.fn();
    const unsubscribe = session.query.subscribe(onChange);
    session.setQuery("select 2;");
    unsubscribe();
    session.setQuery("select 3;");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("SQL を実行し終えるか、初期の状態に戻し終えるたびに、databaseVersion を増やす", async () => {
    const session = createSqlSession(project, () => fakeDatabase());
    await session.execute("select 1");
    await session.reset();
    expect(session.databaseVersion.getSnapshot()).toBe(2);
  });

  it("別のタブが DB を使っていて断った SQL では、databaseVersion を増やさない", async () => {
    const { database, useElsewhere } = createInProcessDatabase({ storageName: "node/test" });
    useElsewhere();
    const session = createSqlSession(project, () => database);
    const result = await session.execute("select 1");
    expect({
      refused: result !== undefined && "error" in result,
      status: session.status.getSnapshot().kind,
      version: session.databaseVersion.getSnapshot(),
    }).toStrictEqual({ refused: true, status: "in-use", version: 0 });
  });

  it(
    "DB を別のタブに渡した後に断った SQL では、databaseVersion を増やさない",
    { timeout: DB_BOOT_TIMEOUT_MS },
    async () => {
      const { database, takeElsewhere } = createInProcessDatabase({ storageName: "node/test" });
      const session = createSqlSession(project, () => database);
      await session.execute("select 1");
      await takeElsewhere();
      const result = await session.execute("select 1");
      expect({
        refused: result !== undefined && "error" in result,
        status: session.status.getSnapshot().kind,
        version: session.databaseVersion.getSnapshot(),
      }).toStrictEqual({ refused: true, status: "switched", version: 1 });
    },
  );

  it("最後の実行の結果を持ち、実行ごとに id を増やす", async () => {
    const session = createSqlSession(project, () => fakeDatabase());
    await session.execute("select 1");
    await session.execute("select 2");
    expect(session.shown.getSnapshot()).toStrictEqual({ id: 2, response });
  });

  it("スキーマを読んでも、実行中と DB を変えた印を変えない", async () => {
    const session = createSqlSession(project, () => fakeDatabase());
    const states: boolean[] = [];
    session.running.subscribe(() => states.push(session.running.getSnapshot()));
    const schema = await session.readSchema();
    expect({
      schema,
      states,
      changed: session.databaseChanged.getSnapshot(),
      version: session.databaseVersion.getSnapshot(),
    }).toStrictEqual({
      schema: { schema: { tables: [] } },
      states: [],
      changed: false,
      version: 0,
    });
  });

  it("実行の間は、実行中にする", () => {
    const session = createSqlSession(project, () => fakeDatabase(never));
    void session.execute("select 1");
    expect(session.running.getSnapshot()).toBe(true);
  });

  it("実行が終わったら、結果を返し、実行中を外す", async () => {
    const session = createSqlSession(project, () => fakeDatabase());
    const result = await session.execute("select 1");
    expect({ result, running: session.running.getSnapshot() }).toStrictEqual({
      result: response,
      running: false,
    });
  });

  it("実行中に呼んだときは、実行せずに error を返す", async () => {
    const run = vi.fn(never);
    const session = createSqlSession(project, () => ({
      ...fakeDatabase(run),
      phase: createStore<LoadPhase>({ kind: "ready" }),
    }));
    void session.execute("select 1");
    const second = await session.execute("select 2");
    expect({ second, calls: run.mock.calls.length }).toStrictEqual({
      second: { error: { message: "前の SQL を実行しています" }, ms: 0 },
      calls: 1,
    });
  });

  it("開いた直後は DB を変えていない扱いにし、SQL を実行すると変えた扱いにする", async () => {
    const session = createSqlSession(project, () => fakeDatabase());
    const before = session.databaseChanged.getSnapshot();
    await session.execute("select 1");
    expect([before, session.databaseChanged.getSnapshot()]).toStrictEqual([false, true]);
  });

  it("実行が失敗しても、DB を変えた扱いにする", async () => {
    const session = createSqlSession(project, () =>
      fakeDatabase(async () => Promise.reject(new Error("止まった"))),
    );
    await session.execute("delete from t").catch(() => undefined);
    expect(session.databaseChanged.getSnapshot()).toBe(true);
  });

  it("DB を IndexedDB に残すときは、開いたときから DB を変えた扱いにする", () => {
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: { kind: "empty" },
      storage: {
        load: async () => ({ kind: "empty" }),
        save: async () => {},
        clear: async () => {},
      },
      keepsDatabase: true,
    });
    expect(session.databaseChanged.getSnapshot()).toBe(true);
  });

  it("初期の状態に戻すと、DB を変えていない扱いに戻す", async () => {
    const session = createSqlSession(project, () => fakeDatabase());
    await session.execute("delete from t");
    await session.reset();
    expect(session.databaseChanged.getSnapshot()).toBe(false);
  });

  it(
    "初回の読み込み中に実行し、その読み込みだけ失敗したら、読み込み直して実行する",
    { timeout: DB_BOOT_TIMEOUT_MS },
    async () => {
      const fake = createInProcessDatabase();
      fake.failNextLoad();
      const session = createSqlSession(project, () => fake.database);
      void session.load();
      const result = await session.execute("select 1");
      expect({
        rows: result && "results" in result ? result.results[0]?.rows : result,
        written: session.databaseWritten.getSnapshot(),
      }).toStrictEqual({ rows: [[1]], written: false });
    },
  );

  it("初回の読み込みを待つ間は executed を立てず、待った後に立てる", async () => {
    let finish: () => void = () => undefined;
    const session = createSqlSession(project, () => ({
      ...fakeDatabase(),
      phase: createStore<LoadPhase>({ kind: "loading" }),
      load: () => new Promise<void>((resolve) => (finish = resolve)),
    }));
    const executing = session.execute("select 1");
    const waiting = session.executed.getSnapshot();
    finish();
    await executing;
    expect([waiting, session.executed.getSnapshot()]).toStrictEqual([false, true]);
  });

  it("load は、DB の読み込みを始める", async () => {
    const database = fakeDatabase();
    await createSqlSession(project, () => database).load();
    expect(database.load).toHaveBeenCalledTimes(1);
  });

  it("別のタブが DB を使っていて断った結果は、表に出す結果にしない", async () => {
    const { database, useElsewhere } = createInProcessDatabase({ storageName: "node/test" });
    useElsewhere();
    const session = createSqlSession(project, () => database);
    await session.execute("select 1");
    expect(session.shown.getSnapshot()).toBeUndefined();
  });

  it("別のタブが DB を使っていても、確認を出さない戻しの失敗は、ほかの失敗にする", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const session = createSqlSession(
      project,
      () => ({
        ...fakeDatabase(),
        status: createStore<DatabaseStatus>({ kind: "in-use" }),
      }),
      {
        saved: { kind: "empty" },
        storage: {
          load: async () => ({ kind: "empty" }),
          save: async () => undefined,
          clear: async () => {
            throw new Error("削除できない");
          },
        },
      },
    );
    session.pendingReset.start();
    await session.pendingReset.commit();
    expect(session.pendingReset.failed.getSnapshot()).toBe("other");
  });
});

describe("入力欄の SQL の保存", () => {
  const storage = () => {
    const saves: SqlRecord[] = [];
    const workspace: Workspace<SqlRecord> = {
      load: async () => ({ kind: "empty" }),
      save: async (record) => {
        saves.push(record);
      },
      clear: async () => undefined,
    };
    return { workspace, saves };
  };

  it("保存した SQL があるときは、入力欄の初期値にする", () => {
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: { kind: "saved", record: { sql: "select 9;", version: "v1", savedAt: 1 } },
      storage: storage().workspace,
    });
    expect(session.query.getSnapshot()).toBe("select 9;");
  });

  it.each([
    ["文字列でない SQL", { sql: 1, version: "v1" }],
    ["文字列でない version", { sql: "select 9;", version: 1 }],
    ["オブジェクトでない値", "x"],
  ])("保存したレコードが %s を持つときは、open のファイルの中身を初期値にする", (_, record) => {
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: { kind: "saved", record },
      storage: storage().workspace,
    });
    expect(session.query.getSnapshot()).toBe("select 1;");
  });

  it("入力欄の SQL を変えると、保存してあったバージョンで保存する", async () => {
    const { workspace, saves } = storage();
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: { kind: "saved", record: { sql: "select 9;", version: "v0", savedAt: 1 } },
      storage: workspace,
      now: () => 5,
    });
    session.setQuery("select 2;");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(saves).toStrictEqual([{ sql: "select 2;", version: "v0", savedAt: 5 }]);
  });

  const savedRecord = {
    kind: "saved",
    record: { sql: "select 9;", version: "v0", savedAt: 1 },
  } as const;

  it("保存した SQL があるときは hasSaved を true に、無いときは false にする", () => {
    const withSaved = createSqlSession(project, () => fakeDatabase(), {
      saved: savedRecord,
      storage: storage().workspace,
    });
    const without = createSqlSession(project, () => fakeDatabase());
    expect([withSaved.hasSaved.getSnapshot(), without.hasSaved.getSnapshot()]).toStrictEqual([
      true,
      false,
    ]);
  });

  it("保存が通ると hasSaved を true にし、IndexedDB を読めないときは false のままにする", async () => {
    const available = createSqlSession(project, () => fakeDatabase(), {
      saved: { kind: "empty" },
      storage: storage().workspace,
    });
    const unavailable = createSqlSession(project, () => fakeDatabase(), {
      saved: { kind: "unavailable" },
      storage: storage().workspace,
    });
    available.setQuery("select 2;");
    unavailable.setQuery("select 2;");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect([available.hasSaved.getSnapshot(), unavailable.hasSaved.getSnapshot()]).toStrictEqual([
      true,
      false,
    ]);
  });

  it("保存が失敗したときは hasSaved を true にしない", async () => {
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: { kind: "empty" },
      storage: {
        ...storage().workspace,
        save: async () => {
          throw new Error("容量");
        },
      },
    });
    session.setQuery("select 2;");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(session.hasSaved.getSnapshot()).toBe(false);
  });

  it("reset は、保存した SQL を消し、入力欄を初期の SQL に戻し、hasSaved を false にする", async () => {
    const clear = vi.fn(async () => undefined);
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: savedRecord,
      storage: { ...storage().workspace, clear },
    });
    await session.reset();
    expect({
      clears: clear.mock.calls.length,
      query: session.query.getSnapshot(),
      hasSaved: session.hasSaved.getSnapshot(),
      resets: session.resets.getSnapshot(),
    }).toStrictEqual({ clears: 1, query: "select 1;", hasSaved: false, resets: 1 });
  });

  it("reset は、DB も消す。DB を消せないときは失敗し、保存した SQL と入力欄を変えない", async () => {
    const database = {
      ...fakeDatabase(),
      clear: vi.fn(async () => Promise.reject(new Error("消せない"))),
    };
    const clearSaved = vi.fn(async () => undefined);
    const session = createSqlSession(project, () => database, {
      saved: savedRecord,
      storage: { ...storage().workspace, clear: clearSaved },
    });
    session.setQuery("select 3;");
    await expect(session.reset()).rejects.toThrow("消せない");
    expect({
      clears: database.clear.mock.calls.length,
      savedClears: clearSaved.mock.calls.length,
      query: session.query.getSnapshot(),
      hasSaved: session.hasSaved.getSnapshot(),
    }).toStrictEqual({ clears: 1, savedClears: 0, query: "select 3;", hasSaved: true });
  });

  it("reset の後に入力欄を変えると、プロジェクトのバージョンで保存する", async () => {
    const { workspace, saves } = storage();
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: savedRecord,
      storage: workspace,
      now: () => 7,
    });
    await session.reset();
    session.setQuery("select 2;");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(saves).toStrictEqual([{ sql: "select 2;", version: "v1", savedAt: 7 }]);
  });

  it("reset は、待っている保存の後に、保存した SQL を消す", async () => {
    const calls: string[] = [];
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: savedRecord,
      storage: {
        load: async () => ({ kind: "empty" }),
        save: async (record) => {
          calls.push(`save ${record.sql}`);
        },
        clear: async () => {
          calls.push("clear");
        },
      },
    });
    session.setQuery("select 2;");
    await session.reset();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls).toStrictEqual(["save select 2;", "clear"]);
  });

  it("reset の後に、エディタが初期の SQL を変更として通知しても、保存しない", async () => {
    const { workspace, saves } = storage();
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: savedRecord,
      storage: workspace,
    });
    await session.reset();
    session.setQuery("select 1;");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect({ saves, hasSaved: session.hasSaved.getSnapshot() }).toStrictEqual({
      saves: [],
      hasSaved: false,
    });
  });

  it("消している間の setQuery は、保存しない", async () => {
    const { workspace, saves } = storage();
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: savedRecord,
      storage: workspace,
    });
    const resetting = session.reset();
    session.setQuery("select 2;");
    await resetting;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(saves).toStrictEqual([]);
  });

  it("reset を重ねて呼んでも、消す操作は 1 回にする", async () => {
    const clear = vi.fn(async () => undefined);
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: savedRecord,
      storage: { ...storage().workspace, clear },
    });
    await Promise.all([session.reset(), session.reset()]);
    expect(clear).toHaveBeenCalledTimes(1);
  });

  const failingClear = () => ({
    ...storage().workspace,
    clear: async () => {
      throw new Error("消せない");
    },
  });

  it("消せなかったときは、reset が失敗する", async () => {
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: savedRecord,
      storage: failingClear(),
    });
    await expect(session.reset()).rejects.toThrow("消せない");
  });

  it("消せなかったときは、入力欄と hasSaved を変えない", async () => {
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: savedRecord,
      storage: failingClear(),
    });
    await session.reset().catch(() => undefined);
    expect({
      query: session.query.getSnapshot(),
      hasSaved: session.hasSaved.getSnapshot(),
    }).toStrictEqual({ query: "select 9;", hasSaved: true });
  });

  it("手動の保存は、SQL を実行せずに終わり、保存した時刻を持つ", async () => {
    const run = vi.fn(async () => response);
    const { workspace } = storage();
    const session = createSqlSession(project, () => fakeDatabase(run), {
      saved: { kind: "empty" },
      storage: workspace,
      now: () => 5,
    });
    session.setQuery("delete from t;");
    await expect(session.save()).resolves.toBe("saved");
    expect(session.savedAt.getSnapshot()).toBe(5);
    expect(run).not.toHaveBeenCalled();
  });

  it("手動の保存は、失敗した保存をもう一度行う", async () => {
    const { workspace, saves } = storage();
    const save = workspace.save;
    let fails = 1;
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: { kind: "empty" },
      storage: {
        ...workspace,
        save: (record) => (fails-- > 0 ? Promise.reject(new Error("失敗")) : save(record)),
      },
    });
    session.setQuery("select 2;");
    await expect(session.save()).resolves.toBe("failed");
    await expect(session.save()).resolves.toBe("saved");
    expect(saves.map((record) => record.sql)).toStrictEqual(["select 2;"]);
  });

  it.each([
    ["通るときは saved", false, "saved"],
    ["失敗するときは failed", true, "failed"],
  ])(
    "書き込み中の SQL は、もう一度書かずに結末を待ち、その書き込みが%s を返す",
    async (_, fails, result) => {
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const written: string[] = [];
      const session = createSqlSession(project, () => fakeDatabase(), {
        saved: { kind: "empty" },
        storage: {
          ...storage().workspace,
          save: async (record) => {
            written.push(record.sql);
            if (written.length === 1) throw new Error("失敗");
            await gate;
            if (fails) throw new Error("失敗");
          },
        },
      });
      session.setQuery("select 2;");
      await new Promise((resolve) => setTimeout(resolve, 0));
      session.setQuery("select 3;");
      await new Promise((resolve) => setTimeout(resolve, 0));
      const saved = session.save();
      release();
      await expect(saved).resolves.toBe(result);
      expect(written).toStrictEqual(["select 2;", "select 3;"]);
    },
  );

  it("保存できないブラウザの手動の保存は、unavailable を返す", async () => {
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: { kind: "unavailable" },
      storage: storage().workspace,
    });
    await expect(session.save()).resolves.toBe("unavailable");
  });

  it("保存の途中に何度押しても、もう 1 回だけ保存して、最後の結末を返す", async () => {
    const { workspace, saves } = storage();
    const save = workspace.save;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let fails = 1;
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: { kind: "empty" },
      storage: {
        ...workspace,
        save: async (record) => {
          await gate;
          if (fails-- > 0) throw new Error("失敗");
          await save(record);
        },
      },
    });
    session.setQuery("select 2;");
    const results = [session.save(), session.save(), session.save()];
    release();
    await expect(Promise.all(results)).resolves.toStrictEqual(["saved", "saved", "saved"]);
    expect(saves.map((record) => record.sql)).toStrictEqual(["select 2;"]);
  });

  /** 保存が失敗したままの session と、リセットの削除を止める関数。 */
  const failedBeforeReset = async () => {
    const { workspace, saves } = storage();
    const save = workspace.save;
    let fails = 1;
    let finishClear: (failure?: Error) => void = () => undefined;
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: { kind: "empty" },
      storage: {
        ...workspace,
        save: (record) => (fails-- > 0 ? Promise.reject(new Error("失敗")) : save(record)),
        clear: () =>
          new Promise<void>((resolve, reject) => {
            finishClear = (failure) => (failure ? reject(failure) : resolve());
          }),
      },
    });
    session.setQuery("select 2;");
    await new Promise((resolve) => setTimeout(resolve, 0));
    const reset = session.reset();
    await new Promise((resolve) => setTimeout(resolve, 0));
    return { session, saves, reset, finishClear: (failure?: Error) => finishClear(failure) };
  };

  it("初期の状態に戻す途中の保存は、戻し終わるのを待ち、消した SQL を書き戻さない", async () => {
    const { session, saves, reset, finishClear } = await failedBeforeReset();
    const saved = session.save();
    finishClear();
    await reset;
    await expect(saved).resolves.toBe("saved");
    expect(saves).toStrictEqual([]);
  });

  it("初期の状態に戻せなかったときは、今の SQL を保存する", async () => {
    const { session, saves, reset, finishClear } = await failedBeforeReset();
    const saved = session.save();
    finishClear(new Error("消せない"));
    await expect(reset).rejects.toThrow("消せない");
    await expect(saved).resolves.toBe("saved");
    expect(saves.map((record) => record.sql)).toStrictEqual(["select 2;"]);
  });

  /**
   * 1 つ目の書き込みの途中で 2 つ目を待たせ、削除に失敗するリセットを終えた session。
   * 1 つ目の書き込みは成功し、2 つ目はリセットが捨てる。
   */
  const droppedByFailedReset = async (rewriteFails = false) => {
    const { workspace, saves } = storage();
    const save = workspace.save;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let writes = 0;
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: { kind: "empty" },
      storage: {
        ...workspace,
        save: async (record) => {
          if (writes++ === 0) await gate;
          else if (rewriteFails) throw new Error("失敗");
          await save(record);
        },
        clear: async () => {
          throw new Error("消せない");
        },
      },
    });
    session.setQuery("select 2;");
    await new Promise((resolve) => setTimeout(resolve, 0));
    session.setQuery("select 3;");
    const reset = session.reset();
    await new Promise((resolve) => setTimeout(resolve, 0));
    release();
    await expect(reset).rejects.toThrow("消せない");
    return { session, saves };
  };

  it("削除の失敗の後の保存は、リセットが捨てた SQL を書く", async () => {
    const { session, saves } = await droppedByFailedReset();
    await expect(session.save()).resolves.toBe("saved");
    expect(saves.map((record) => record.sql)).toStrictEqual(["select 2;", "select 3;"]);
  });

  it("削除の失敗の後の書き直しも失敗したときは、failed を返す", async () => {
    const { session, saves } = await droppedByFailedReset(true);
    await expect(session.save()).resolves.toBe("failed");
    expect(saves.map((record) => record.sql)).toStrictEqual(["select 2;"]);
  });

  it("書き換えていない SQL の保存は、削除の失敗の後も何も書かない", async () => {
    const { workspace, saves } = storage();
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: savedRecord,
      storage: {
        ...workspace,
        clear: async () => {
          throw new Error("消せない");
        },
      },
    });
    await expect(session.reset()).rejects.toThrow("消せない");
    await expect(session.save()).resolves.toBe("saved");
    expect(saves).toStrictEqual([]);
  });

  it("実行した後の手動の保存は、SQL の実行の回数を増やさない", async () => {
    const run = vi.fn(async () => response);
    const session = createSqlSession(project, () => fakeDatabase(run), {
      saved: { kind: "empty" },
      storage: storage().workspace,
    });
    session.setQuery("select 2;");
    await session.execute("select 2;");
    const ran = run.mock.calls.length;
    await expect(session.save()).resolves.toBe("saved");
    expect(run).toHaveBeenCalledTimes(ran);
  });

  it("IndexedDB を読めないときは、canSave を false にする", () => {
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: { kind: "unavailable" },
      storage: storage().workspace,
    });
    expect(session.canSave).toBe(false);
  });
});

describe("createSessionOpener", () => {
  it("埋め込みの ID の保存先から読んだレコードを、SqlSession に渡す", async () => {
    const saved = { kind: "saved", record: { sql: "x", version: "v1", savedAt: 1 } } as const;
    const openWorkspace = vi.fn(
      (): Workspace<SqlRecord> => ({
        load: async () => saved,
        save: async () => undefined,
        clear: async () => undefined,
      }),
    );
    const create = vi.fn((_: unknown, persistence: SqlPersistence) =>
      createSqlSession(project, () => fakeDatabase(), persistence),
    );
    const open = createSessionOpener(
      () => Promise.resolve({ kind: "opened", project, embedId: "a/b" }),
      create,
      openWorkspace,
    );
    await open("?project=a/b");
    expect({
      embedId: openWorkspace.mock.calls,
      saved: create.mock.calls[0]?.[1].saved,
    }).toStrictEqual({ embedId: [["a/b"]], saved });
  });

  const opened: ProjectLoad<"sql"> = { kind: "opened", project, embedId: "a/b" };

  it("同じプロジェクトの読み込みには、同じ Promise を返す", () => {
    const load = Promise.resolve(opened);
    const open = createSessionOpener(
      () => load,
      () => createSqlSession(project, () => fakeDatabase()),
    );
    expect(open("?project=a/b")).toBe(open("?project=a/b"));
  });

  it("同じプロジェクトの読み込みでは、SqlSession を 1 つだけ作る", async () => {
    const load = Promise.resolve(opened);
    const create = vi.fn(() => createSqlSession(project, () => fakeDatabase()));
    const open = createSessionOpener(() => load, create);
    await Promise.all([open("?project=a/b"), open("?project=a/b")]);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("プロジェクトを開けなかったときは、開けなかった結果を返す", async () => {
    const failed: ProjectLoad<"sql"> = { kind: "failed", embedId: "a/b", reason: "unavailable" };
    const create = vi.fn();
    const open = createSessionOpener(() => Promise.resolve(failed), create);
    expect({ result: await open("?project=a/b"), created: create.mock.calls.length }).toStrictEqual(
      { result: failed, created: 0 },
    );
  });
});

describe("切り替えの確認に使う印", () => {
  const answerXactStatus = (
    sql: string,
    statuses: ReadonlyMap<number, "committed" | "aborted">,
  ) => {
    const match = sql.match(/generate_series\((\d+)::bigint,\s*(\d+)::bigint\)/);
    if (!match) return undefined;
    const start = Number(match[1]);
    const end = Number(match[2]);
    let hasNonAborted = false;
    for (let id = start; id <= end; id++) {
      if (statuses.get(id) !== "aborted") hasNonAborted = true;
    }
    return { results: [{ ...emptyResult, rows: [[hasNonAborted]] }], ms: 0 };
  };

  /** 実行のたびに、書き込みの SQL なら次に振るトランザクション ID を進める DB。 */
  const writableDatabase = () => {
    let next = 10;
    const statuses = new Map<number, "committed" | "aborted">();
    return probingDatabase(async (sql) => {
      if (sql.includes("pg_current_snapshot")) {
        return { results: [{ ...emptyResult, rows: [[String(next), false]] }], ms: 0 };
      }
      if (sql.includes("pg_xact_status")) {
        return answerXactStatus(sql, statuses) ?? response;
      }
      if (/^(insert|update|delete|create|drop)/i.test(sql)) {
        statuses.set(next, "committed");
        next++;
      }
      return response;
    });
  };
  const emptyResult = {
    fields: [],
    fieldTypes: [],
    rows: [],
    affectedRows: 0,
    totalRows: 0,
    truncated: false,
  };
  const noSave: Workspace<SqlRecord> = {
    load: async () => ({ kind: "empty" }),
    save: async () => undefined,
    clear: async () => undefined,
  };

  it("開いただけでは、DB を変えた印も、入力欄を保存していない印も立てない", () => {
    const session = createSqlSession(project, writableDatabase);
    expect([
      session.databaseWritten.getSnapshot(),
      session.queryUnsaved.getSnapshot(),
    ]).toStrictEqual([false, false]);
  });

  it("SELECT だけを実行しても、DB を変えた印を立てない", async () => {
    const session = createSqlSession(project, writableDatabase);
    await session.execute("select 1");
    expect(session.databaseWritten.getSnapshot()).toBe(false);
  });

  it.each(["insert into t values (1)", "update t set id = 2", "delete from t", "drop table t"])(
    "%s を実行すると、DB を変えた印を立てる",
    async (sql) => {
      const session = createSqlSession(project, writableDatabase);
      await session.execute(sql);
      expect(session.databaseWritten.getSnapshot()).toBe(true);
    },
  );

  it("開いているトランザクションに ID が振られていれば、DB を変えた印を立てる", async () => {
    const session = createSqlSession(project, () =>
      probingDatabase(async (sql) =>
        sql.includes("pg_current_snapshot")
          ? { results: [{ ...emptyResult, rows: [["10", true]] }], ms: 0 }
          : response,
      ),
    );
    await session.execute("begin; insert into t values (1)");
    expect(session.databaseWritten.getSnapshot()).toBe(true);
  });

  it("ID が振られたかを読めないときは、DB を変えた印を立てる", async () => {
    const session = createSqlSession(project, () => fakeDatabase());
    await session.execute("select 1");
    expect(session.databaseWritten.getSnapshot()).toBe(true);
  });

  it("初期の状態に戻すと、DB を変えた印と入力欄を保存していない印を外す", async () => {
    const session = createSqlSession(project, writableDatabase, {
      saved: { kind: "unavailable" },
      storage: noSave,
    });
    await session.execute("insert into t values (1)");
    session.setQuery("select 2;");
    await session.reset();
    expect([
      session.databaseWritten.getSnapshot(),
      session.queryUnsaved.getSnapshot(),
    ]).toStrictEqual([false, false]);
  });

  it("入力欄を変えると保存していない印を立て、その SQL の保存が通ると外す", async () => {
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: { kind: "empty" },
      storage: noSave,
    });
    session.setQuery("select 2;");
    const during = session.queryUnsaved.getSnapshot();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect([during, session.queryUnsaved.getSnapshot()]).toStrictEqual([true, false]);
  });

  it("前の保存が通っても、後の変更が保存を待っている間は、保存していない印を外さない", async () => {
    const pending: (() => void)[] = [];
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: { kind: "empty" },
      storage: {
        ...noSave,
        save: () => new Promise<void>((resolve) => pending.push(resolve)),
      },
    });
    session.setQuery("select 2;");
    session.setQuery("select 3;");
    pending.shift()?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const afterFirst = session.queryUnsaved.getSnapshot();
    pending.shift()?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect([afterFirst, session.queryUnsaved.getSnapshot()]).toStrictEqual([true, false]);
  });

  it("保存が失敗したときは、保存していない印を外さない", async () => {
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: { kind: "empty" },
      storage: {
        ...noSave,
        save: async () => {
          throw new Error("容量");
        },
      },
    });
    session.setQuery("select 2;");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(session.queryUnsaved.getSnapshot()).toBe(true);
  });

  it("IndexedDB を読めないときは、入力欄を変えた後は保存していない印を外さない", async () => {
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: { kind: "unavailable" },
      storage: noSave,
    });
    session.setQuery("select 2;");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(session.queryUnsaved.getSnapshot()).toBe(true);
  });

  /**
   * トランザクション中の振る舞いを模した偽 DB。
   * BEGIN の後にクエリ（probe を含む）が走ってから SET TRANSACTION が来ると PostgreSQL と同じく 25001 エラーを返し、ロールバックする。
   * 書き込みを伴う ROLLBACK とエラーでも実際の PGlite と同じくトランザクション ID を進め、状態を aborted として記録する。
   */
  const transactionalDatabase = () => {
    let next = 10;
    let inTx = false;
    let ranQueryInTx = false;
    let writtenInTx = false;
    const statuses = new Map<number, "committed" | "aborted">();
    const finishTx = (outcome: "committed" | "aborted") => {
      if (writtenInTx) {
        statuses.set(next, outcome);
        next++;
      }
      inTx = false;
      ranQueryInTx = false;
      writtenInTx = false;
    };
    const txResponse = (extra?: Partial<SqlResponse>): SqlResponse =>
      inTx ? { ...response, inTransaction: true, ...extra } : { ...response, ...extra };
    return probingDatabase(async (sql) => {
      const trimmed = sql.trim();
      if (trimmed.includes("pg_current_snapshot")) {
        if (inTx) ranQueryInTx = true;
        return {
          results: [{ ...emptyResult, rows: [[String(next), inTx && writtenInTx]] }],
          ms: 0,
          ...(inTx && { inTransaction: true }),
        };
      }
      if (trimmed.includes("pg_xact_status")) {
        return answerXactStatus(trimmed, statuses) ?? response;
      }
      if (/^begin\b/i.test(trimmed)) {
        inTx = true;
        ranQueryInTx = false;
        writtenInTx = false;
        return txResponse();
      }
      if (/^set\s+transaction\b/i.test(trimmed)) {
        if (ranQueryInTx) {
          finishTx("aborted");
          return {
            error: {
              message: "SET TRANSACTION ISOLATION LEVEL must be called before any query",
              code: "25001",
            },
            ms: 0,
          };
        }
        return txResponse();
      }
      if (/^commit\b/i.test(trimmed)) {
        finishTx("committed");
        return response;
      }
      if (/^rollback\b/i.test(trimmed)) {
        finishTx("aborted");
        return response;
      }
      if (/^error\b/i.test(trimmed)) {
        finishTx("aborted");
        return { error: { message: "構文エラー", code: "42601" }, ms: 0 };
      }
      if (inTx) ranQueryInTx = true;
      if (/^(insert|update|delete|create|drop)\b/i.test(trimmed)) {
        if (inTx) writtenInTx = true;
        else {
          statuses.set(next, "committed");
          next++;
        }
      }
      return txResponse();
    });
  };

  it("BEGIN と SET TRANSACTION の間に検出用の SELECT を挟まず、書き込みなしの COMMIT 後は inTransaction と databaseWritten を false にする", async () => {
    const session = createSqlSession(project, transactionalDatabase);
    await session.execute("BEGIN;");
    const afterBegin = session.inTransaction.getSnapshot();
    const setTx = await session.execute("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;");
    const afterSetTx = session.inTransaction.getSnapshot();
    await session.execute("SELECT 1;");
    const afterSelect = session.inTransaction.getSnapshot();
    await session.execute("COMMIT;");
    expect({
      setTxHasError: setTx === undefined || "error" in setTx,
      afterBegin,
      afterSetTx,
      afterSelect,
      afterCommitInTx: session.inTransaction.getSnapshot(),
      afterCommitWritten: session.databaseWritten.getSnapshot(),
    }).toStrictEqual({
      setTxHasError: false,
      afterBegin: true,
      afterSetTx: true,
      afterSelect: true,
      afterCommitInTx: false,
      afterCommitWritten: false,
    });
  });

  it("BEGIN の後に SET TRANSACTION と INSERT を実行して COMMIT すると、inTransaction を false、databaseWritten を true にする", async () => {
    const session = createSqlSession(project, transactionalDatabase);
    await session.execute("BEGIN;");
    const setTx = await session.execute("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;");
    await session.execute("INSERT INTO t VALUES (1);");
    const duringTx = session.inTransaction.getSnapshot();
    await session.execute("COMMIT;");
    expect({
      setTxHasError: setTx === undefined || "error" in setTx,
      duringTx,
      afterCommitInTx: session.inTransaction.getSnapshot(),
      afterCommitWritten: session.databaseWritten.getSnapshot(),
    }).toStrictEqual({
      setTxHasError: false,
      duringTx: true,
      afterCommitInTx: false,
      afterCommitWritten: true,
    });
  });

  it("BEGIN の後に書き込みなしで ROLLBACK すると、inTransaction と databaseWritten を false にする", async () => {
    const session = createSqlSession(project, transactionalDatabase);
    await session.execute("BEGIN;");
    const duringTx = session.inTransaction.getSnapshot();
    await session.execute("ROLLBACK;");
    expect({
      duringTx,
      afterRollbackInTx: session.inTransaction.getSnapshot(),
      afterRollbackWritten: session.databaseWritten.getSnapshot(),
    }).toStrictEqual({
      duringTx: true,
      afterRollbackInTx: false,
      afterRollbackWritten: false,
    });
  });

  it("トランザクション中に SQL がエラーになり自動ロールバックされると、inTransaction を false にする", async () => {
    const session = createSqlSession(project, transactionalDatabase);
    await session.execute("BEGIN;");
    const duringTx = session.inTransaction.getSnapshot();
    await session.execute("ERROR;");
    expect({
      duringTx,
      afterErrorInTx: session.inTransaction.getSnapshot(),
      afterErrorWritten: session.databaseWritten.getSnapshot(),
    }).toStrictEqual({
      duringTx: true,
      afterErrorInTx: false,
      afterErrorWritten: false,
    });
  });

  it("トランザクション中に reset すると、inTransaction を false に戻す", async () => {
    const session = createSqlSession(project, transactionalDatabase);
    await session.execute("BEGIN;");
    const duringTx = session.inTransaction.getSnapshot();
    await session.reset();
    expect({
      duringTx,
      afterResetInTx: session.inTransaction.getSnapshot(),
    }).toStrictEqual({
      duringTx: true,
      afterResetInTx: false,
    });
  });

  it("トランザクション中に database.run が予期せず reject すると、inTransaction を false に戻し安全側に databaseWritten を true にして再 throw する", async () => {
    let failNext = false;
    const session = createSqlSession(project, () =>
      probingDatabase(async (sql) => {
        if (sql.includes("pg_current_snapshot")) {
          return { results: [{ ...emptyResult, rows: [["10", false]] }], ms: 0 };
        }
        if (failNext) throw new Error("worker 停止");
        return { ...response, inTransaction: true };
      }),
    );
    await session.execute("BEGIN;");
    expect(session.inTransaction.getSnapshot()).toBe(true);
    failNext = true;
    await expect(session.execute("SELECT 1;")).rejects.toThrow("worker 停止");
    expect({
      inTransaction: session.inTransaction.getSnapshot(),
      databaseWritten: session.databaseWritten.getSnapshot(),
    }).toStrictEqual({ inTransaction: false, databaseWritten: true });
  });

  it("BEGIN の後に書き込んで ROLLBACK しても、すべて aborted なら inTransaction と databaseWritten を false にする", async () => {
    const session = createSqlSession(project, transactionalDatabase);
    await session.execute("BEGIN;");
    await session.execute("CREATE TABLE t(id int);");
    const duringTx = session.inTransaction.getSnapshot();
    await session.execute("ROLLBACK;");
    expect({
      duringTx,
      afterRollbackInTx: session.inTransaction.getSnapshot(),
      afterRollbackWritten: session.databaseWritten.getSnapshot(),
    }).toStrictEqual({
      duringTx: true,
      afterRollbackInTx: false,
      afterRollbackWritten: false,
    });
  });

  it("BEGIN の後に書き込んでエラーで自動ロールバックされても、inTransaction と databaseWritten を false にする", async () => {
    const session = createSqlSession(project, transactionalDatabase);
    await session.execute("BEGIN;");
    await session.execute("INSERT INTO t VALUES (1);");
    await session.execute("ERROR;");
    expect({
      inTransaction: session.inTransaction.getSnapshot(),
      databaseWritten: session.databaseWritten.getSnapshot(),
    }).toStrictEqual({
      inTransaction: false,
      databaseWritten: false,
    });
  });

  it("先に確定した書き込みの後に書き込んで ROLLBACK しても、既存の databaseWritten を消さない", async () => {
    const session = createSqlSession(project, transactionalDatabase);
    await session.execute("INSERT INTO t VALUES (1);");
    expect(session.databaseWritten.getSnapshot()).toBe(true);
    await session.execute("BEGIN;");
    await session.execute("CREATE TABLE temp_t(id int);");
    await session.execute("ROLLBACK;");
    expect({
      inTransaction: session.inTransaction.getSnapshot(),
      databaseWritten: session.databaseWritten.getSnapshot(),
    }).toStrictEqual({
      inTransaction: false,
      databaseWritten: true,
    });
  });

  it("1 回の実行で確定と取消が混在し、範囲内に committed と aborted が両方ある場合は databaseWritten を true にする", async () => {
    let next = 10;
    const statuses = new Map<number, "committed" | "aborted">();
    const session = createSqlSession(project, () =>
      probingDatabase(async (sql) => {
        if (sql.includes("pg_current_snapshot")) {
          return { results: [{ ...emptyResult, rows: [[String(next), false]] }], ms: 0 };
        }
        if (sql.includes("pg_xact_status")) {
          return answerXactStatus(sql, statuses) ?? response;
        }
        statuses.set(next++, "committed");
        statuses.set(next++, "aborted");
        return response;
      }),
    );
    await session.execute(
      "CREATE TABLE t(id int); COMMIT; BEGIN; CREATE TABLE u(id int); ROLLBACK;",
    );
    expect(session.databaseWritten.getSnapshot()).toBe(true);
  });

  it.each([
    ["pg_xact_status が失敗", async () => Promise.reject(new Error("probe 失敗"))],
    [
      "pg_xact_status が NULL を返す",
      async () => ({ results: [{ ...emptyResult, rows: [[null]] }], ms: 0 }),
    ],
  ])("%s したときは、安全側に databaseWritten を true にする", async (_label, onXactStatus) => {
    let next = 10;
    const session = createSqlSession(project, () =>
      probingDatabase(async (sql) => {
        if (sql.includes("pg_current_snapshot")) {
          return { results: [{ ...emptyResult, rows: [[String(next), false]] }], ms: 0 };
        }
        if (sql.includes("pg_xact_status")) return onXactStatus();
        next++;
        return response;
      }),
    );
    await session.execute("CREATE TABLE t(id int);");
    expect(session.databaseWritten.getSnapshot()).toBe(true);
  });

  it.each([
    ["XID の差分が上限を超える", "10", "1011"],
    ["XID が数値でない", "abc", "11"],
  ])(
    "%s ときは、安全側に databaseWritten を true にする",
    async (_label, beforeNext, afterNext) => {
      let probeCount = 0;
      const session = createSqlSession(project, () =>
        probingDatabase(async (sql) => {
          if (sql.includes("pg_current_snapshot")) {
            const next = probeCount++ === 0 ? beforeNext : afterNext;
            return { results: [{ ...emptyResult, rows: [[next, false]] }], ms: 0 };
          }
          return response;
        }),
      );
      await session.execute("SELECT 1;");
      expect(session.databaseWritten.getSnapshot()).toBe(true);
    },
  );
});

/** target の SQL を DB に送った直後に、DB を停止する。 */
const stoppingDuring = (fake: InProcessDatabase, target?: string): WorkerSqlDatabase => ({
  ...fake.database,
  run: (sql) => {
    const sent = fake.database.run(sql);
    if (sql === target) fake.stop();
    return sent;
  },
});

describe("Node の実行環境と同じ DB の、書き換えた印", () => {
  const open = async (sql?: string, stopOn?: string) => {
    const values = new Map<string, string>();
    const writtenMark = createDatabaseWrittenMark("node/test", {
      storage: () => ({
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => void values.set(key, value),
        removeItem: (key) => void values.delete(key),
      }),
      databases: async () => [],
    });
    const fake = createInProcessDatabase({
      initialSql: "create table t (id int)",
      storageName: "node/test",
    });
    const session = createSqlSession(project, () => stoppingDuring(fake, stopOn), {
      saved: { kind: "empty" },
      storage: {
        load: async () => ({ kind: "empty" }),
        save: async () => undefined,
        clear: async () => undefined,
      },
      writtenMark,
    });
    await session.load();
    if (sql !== undefined) await session.execute(sql);
    const mark = () =>
      values.get("fukuemon-playground:database-written:node/test") ??
      values.get("fukuemon-playground:database-clean:node/test");
    return { ...fake, session, mark };
  };

  const COMMIT_THEN_BEGIN = "begin; insert into t values (1); commit; begin";

  it(
    "確定した後に同じ実行で次のトランザクションを開いて停止すると、次の読むだけの実行の後も書き換えた扱いにする",
    { timeout: DB_BOOT_TIMEOUT_MS },
    async () => {
      const { session, mark, stop } = await open(COMMIT_THEN_BEGIN);
      stop();
      await session.execute("select 1");
      expect({ written: session.databaseWritten.getSnapshot(), mark: mark() }).toStrictEqual({
        written: true,
        mark: "written",
      });
    },
  );

  it("読むだけの実行の途中で停止すると、書き換えた扱いにする", async () => {
    const status = createStore<DatabaseStatus>({ kind: "ready" });
    const session = createSqlSession(
      project,
      () => ({
        ...fakeDatabase(async (sql) => {
          if (sql.includes("pg_current_snapshot"))
            return {
              results: [
                {
                  fields: [],
                  fieldTypes: [],
                  rows: [["10", false]],
                  affectedRows: 0,
                  totalRows: 1,
                  truncated: false,
                },
              ],
              ms: 0,
            };
          status.set({ kind: "stopped", reason: "異常終了" });
          return { error: { message: "異常終了" }, ms: 0 };
        }),
        status,
      }),
      {
        saved: { kind: "empty" },
        storage: {
          load: async () => ({ kind: "empty" }),
          save: async () => undefined,
          clear: async () => undefined,
        },
        writtenMark: createDatabaseWrittenMark("node/test", {
          storage: () => ({
            getItem: () => null,
            setItem: () => undefined,
            removeItem: () => undefined,
          }),
          databases: async () => [],
        }),
      },
    );
    await session.execute("select 1");
    expect(session.databaseWritten.getSnapshot()).toBe(true);
  });

  it(
    "トランザクションを開いたまま、初期の状態に戻すのに失敗すると、書き換えた扱いにする",
    { timeout: DB_BOOT_TIMEOUT_MS },
    async () => {
      const { session, mark, failNextDelete } = await open(COMMIT_THEN_BEGIN);
      failNextDelete();
      await expect(session.reset()).rejects.toThrow();
      expect({
        written: session.databaseWritten.getSnapshot(),
        open: session.inTransaction.getSnapshot(),
        mark: mark(),
      }).toStrictEqual({ written: true, open: false, mark: "written" });
    },
  );

  it(
    "保存しない DB は、トランザクションの途中で停止しても書き換えた扱いにしない",
    { timeout: DB_BOOT_TIMEOUT_MS },
    async () => {
      const { database, stop } = createInProcessDatabase();
      const session = createSqlSession(project, () => database);
      await session.execute("begin");
      stop();
      expect(session.databaseWritten.getSnapshot()).toBe(false);
    },
  );

  const INSERT = "insert into t values (1)";
  const openUnsaved = (stopOn: string) => {
    const fake = createInProcessDatabase({ initialSql: "create table t (id int)" });
    const session = createSqlSession(project, () => stoppingDuring(fake, stopOn));
    return session.load().then(() => session);
  };

  it(
    "保存しない DB は、トランザクションの中の SQL の実行の途中に停止しても書き換えた扱いにしない",
    { timeout: DB_BOOT_TIMEOUT_MS },
    async () => {
      const session = await openUnsaved(INSERT);
      await session.execute("begin");
      await session.execute(INSERT);
      expect(session.databaseWritten.getSnapshot()).toBe(false);
    },
  );

  it(
    "保存しない DB は、トランザクションの外の SQL の実行の途中に停止しても書き換えた扱いにしない",
    { timeout: DB_BOOT_TIMEOUT_MS },
    async () => {
      const session = await openUnsaved(INSERT);
      await session.execute(INSERT);
      expect(session.databaseWritten.getSnapshot()).toBe(false);
    },
  );

  it(
    "保存しない DB は、停止の後に書き込むと書き換えた扱いにする",
    { timeout: DB_BOOT_TIMEOUT_MS },
    async () => {
      const session = await openUnsaved(INSERT);
      await session.execute(INSERT);
      await session.execute("insert into t values (2)");
      expect(session.databaseWritten.getSnapshot()).toBe(true);
    },
  );

  it(
    "保存する DB は、トランザクションの中の SQL の実行の途中に停止すると書き換えた扱いにする",
    { timeout: DB_BOOT_TIMEOUT_MS },
    async () => {
      const { session } = await open(undefined, INSERT);
      await session.execute("begin");
      await session.execute(INSERT);
      expect(session.databaseWritten.getSnapshot()).toBe(true);
    },
  );

  it.each([
    ["実行していない", undefined, "clean"],
    ["読むだけの", "select 1", "clean"],
    ["書き込みの", "insert into t values (1)", "written"],
    ["開いたままの", "begin", undefined],
  ])("%s実行の後の印", { timeout: DB_BOOT_TIMEOUT_MS }, async (_label, sql, expected) => {
    const { mark } = await open(sql);
    expect(mark()).toBe(expected);
  });

  it("初期の状態に戻すと、印を消す", { timeout: DB_BOOT_TIMEOUT_MS }, async () => {
    const { session, mark } = await open("insert into t values (1)");
    await session.reset();
    expect(mark()).toBeUndefined();
  });

  const memoryStorage = () => {
    const values = new Map<string, string>();
    return {
      values,
      storage: () => ({
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => void values.set(key, value),
        removeItem: (key: string) => void values.delete(key),
      }),
    };
  };
  const WRITTEN_KEY = "fukuemon-playground:database-written:node/test";

  it(
    "保存した SQL の削除を待つ間に別のタブが書いた written を、消さない",
    { timeout: DB_BOOT_TIMEOUT_MS },
    async () => {
      const { values, storage } = memoryStorage();
      const openMark = (names: string[] = []) =>
        createDatabaseWrittenMark("node/test", {
          storage,
          databases: async () => names.map((name) => ({ name })),
        });
      let clearCalled: () => void = () => undefined;
      const clearing = new Promise<void>((resolve) => (clearCalled = resolve));
      let finishClear: () => void = () => undefined;
      const { database } = createInProcessDatabase({
        initialSql: "create table t (id int)",
        storageName: "node/test",
      });
      const tabA = createSqlSession(project, () => database, {
        saved: { kind: "empty" },
        storage: {
          load: async () => ({ kind: "empty" }),
          save: async () => undefined,
          clear: () => {
            clearCalled();
            return new Promise<void>((resolve) => (finishClear = resolve));
          },
        },
        writtenMark: openMark(),
      });
      await tabA.load();

      const resetting = tabA.reset();
      await clearing;
      openMark().written();
      finishClear();
      await resetting;
      await tabA.execute("select 1");

      expect({
        written: values.get(WRITTEN_KEY),
        reopened: openMark(["/pglite/node/test"]).prior.getSnapshot(),
      }).toStrictEqual({ written: "written", reopened: true });
    },
  );

  it.each([
    ["保存する DB", "node/test"],
    ["保存しない DB", undefined],
  ])(
    "%sで保存した SQL の削除だけが失敗したら、トランザクションの扱いを終え、入力欄と保存の状態は残す",
    { timeout: DB_BOOT_TIMEOUT_MS },
    async (_label, storageName) => {
      const { values, storage } = memoryStorage();
      const { database } = createInProcessDatabase({
        initialSql: "create table t (id int)",
        ...(storageName !== undefined && { storageName }),
      });
      const session = createSqlSession(project, () => database, {
        saved: { kind: "saved", record: { sql: "select 9;", version: "v0", savedAt: 1 } },
        storage: {
          load: async () => ({ kind: "empty" }),
          save: async () => undefined,
          clear: async () => {
            throw new Error("消せない");
          },
        },
        ...(storageName !== undefined && {
          writtenMark: createDatabaseWrittenMark(storageName, {
            storage,
            databases: async () => [],
          }),
        }),
      });
      const kept = () => ({
        query: session.query.getSnapshot(),
        hasSaved: session.hasSaved.getSnapshot(),
        savedAt: session.savedAt.getSnapshot(),
        queryUnsaved: session.queryUnsaved.getSnapshot(),
        resets: session.resets.getSnapshot(),
      });
      const judged = () => ({
        inTransaction: session.inTransaction.getSnapshot(),
        databaseWritten: session.databaseWritten.getSnapshot(),
        written: values.has(WRITTEN_KEY),
      });
      await session.load();
      await session.execute("insert into t values (1)");
      await session.execute("begin");
      const before = kept();

      await expect(session.reset()).rejects.toThrow("消せない");
      const afterReset = judged();
      await session.execute("select 1");

      const ended = { inTransaction: false, databaseWritten: false, written: false };
      expect({ afterReset, afterRun: judged(), kept: kept() }).toStrictEqual({
        afterReset: ended,
        afterRun: ended,
        kept: before,
      });
    },
  );
});

describe("確認を出さない初期の状態に戻す", () => {
  const record = { sql: "select 2;", version: "v1", savedAt: 1 };

  const open = () => {
    const saved: SqlRecord[] = [];
    const events: string[] = [];
    const storage = {
      load: async () => ({ kind: "empty" }) as const,
      save: vi.fn(async (next: SqlRecord) => {
        events.push("save");
        saved.push(next);
      }),
      clear: vi.fn(async () => {
        events.push("clear");
      }),
    } satisfies Workspace<SqlRecord>;
    const clearDatabase = vi.fn(async () => undefined);
    const run = vi.fn(async (_sql: string) => {
      events.push("run");
      return response;
    });
    const session = createSqlSession(
      project,
      () => ({ ...fakeDatabase(run), clear: clearDatabase }),
      { saved: { kind: "saved", record }, storage },
    );
    return { session, storage, clearDatabase, run, saved, events };
  };

  it("取り消すと、何も消さず、SQL は前のままである", () => {
    const { session, storage, clearDatabase } = open();

    session.pendingReset.start();
    session.pendingReset.undo();

    expect([
      session.query.getSnapshot(),
      storage.clear.mock.calls.length,
      clearDatabase.mock.calls.length,
    ]).toStrictEqual(["select 2;", 0, 0]);
  });

  it("確定は、DB を消さずに保存した SQL を消して、入力欄を初期の SQL にする", async () => {
    const { session, storage, clearDatabase } = open();
    session.pendingReset.start();

    await session.pendingReset.commit();

    expect([
      session.query.getSnapshot(),
      session.hasSaved.getSnapshot(),
      storage.clear.mock.calls.length,
      clearDatabase.mock.calls.length,
    ]).toStrictEqual(["select 1;", false, 1, 0]);
  });

  it("入力で確定すると、打った内容を保存した SQL の削除の後に保存する", async () => {
    const { session, events } = open();
    session.pendingReset.start();

    session.setQuery("select 1; -- typed");
    await vi.waitFor(() => expect(events).toStrictEqual(["clear", "save"]));
    expect(session.query.getSnapshot()).toBe("select 1; -- typed");
  });

  it("実行は、保存した SQL の削除が終わるまで DB に送らない", async () => {
    const { session, storage, run } = open();
    let release: () => void = () => undefined;
    storage.clear.mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)));
    session.pendingReset.start();

    const executed = session.execute("select 1;");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(run).not.toHaveBeenCalled();
    release();
    await executed;

    expect(run).toHaveBeenCalledWith("select 1;");
  });

  it("実行は、確定が終わってから行う", async () => {
    const { session, events } = open();
    session.pendingReset.start();

    await session.execute("select 1;");

    expect(events.slice(0, 2)).toStrictEqual(["clear", "run"]);
  });

  it("前に開いたときに書き換えた印があると、確定せずに確認を求める", async () => {
    const prior = createStore(false);
    const session = createSqlSession(project, () => fakeDatabase(), {
      saved: { kind: "empty" },
      storage: {
        load: async () => ({ kind: "empty" }),
        save: async () => undefined,
        clear: async () => undefined,
      },
      writtenMark: {
        prior,
        written: () => undefined,
        unchanged: () => undefined,
        reset: () => undefined,
        reread: async () => undefined,
        beforeRequest: () => undefined,
      },
    });
    session.pendingReset.start();

    prior.set(true);
    await vi.waitFor(() => expect(session.pendingReset.confirmRequested.getSnapshot()).toBe(true));
    expect([
      session.databaseWritten.getSnapshot(),
      session.pendingReset.state.getSnapshot(),
    ]).toStrictEqual([true, "none"]);
  });
});
