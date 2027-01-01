import { createInProcessDatabase } from "@fukuemon/sql-runtime/testing";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";

import { resetNeedsConfirm } from "../../shared/store/pending-reset";

import { createWorkspace } from "../../infrastructure/persistence/workspace";
import { createSqlSession } from "./session.adapter";
import { type SqlRecord, isSqlRecord } from "./sql-record.logic";

const SCOPE = "article/demo";

describe("SQL だけの画面を 2 つのタブで開いたときの、入力欄の SQL の保存", () => {
  it("先のタブの SQL が知らせなしに消えない", async () => {
    const factory = new IDBFactory();
    const open = async () => {
      const storage = createWorkspace<SqlRecord>("sql", SCOPE, () => factory);
      return createSqlSession(
        { tool: "sql", version: "v1", files: { "query.sql": "select 1" }, open: "query.sql" },
        () => createInProcessDatabase().database,
        { saved: await storage.load(), storage },
      );
    };
    const [first, second] = [await open(), await open()];
    first.setQuery("select 'A'");
    expect(await first.save()).toBe("saved");
    second.setQuery("select 'B'");
    await second.save();

    const saved = await createWorkspace("sql", SCOPE, () => factory).load();
    expect(saved.kind === "saved" && isSqlRecord(saved.record) && saved.record.sql).toBe(
      "select 'A'",
    );
  });
});

const openSqlTab = async (factory: IDBFactory) => {
  const storage = createWorkspace<SqlRecord>("sql", SCOPE, () => factory);
  return createSqlSession(
    { tool: "sql", version: "v1", files: { "query.sql": "select 1" }, open: "query.sql" },
    () => createInProcessDatabase().database,
    { saved: await storage.load(), storage },
  );
};

const savedSql = async (factory: IDBFactory) => {
  const saved = await createWorkspace("sql", SCOPE, () => factory).load();
  return saved.kind === "saved" && isSqlRecord(saved.record) ? saved.record.sql : undefined;
};

const conflictedSqlTabs = async () => {
  const factory = new IDBFactory();
  const [first, second] = [await openSqlTab(factory), await openSqlTab(factory)];
  first.setQuery("select 'A'");
  await first.save();
  second.setQuery("select 'B'");
  expect(await second.save()).toBe("conflict");
  return { factory, first, second };
};

describe("SQL だけの画面で別のタブの保存を知らせた後", () => {
  it("入力は続けられて、保存しない", async () => {
    const { factory, second } = await conflictedSqlTabs();
    second.setQuery("select 'B2'");

    expect(await second.save()).toBe("conflict");
    expect(second.queryUnsaved.getSnapshot()).toBe(true);
    expect(await savedSql(factory)).toBe("select 'A'");
  });

  it("このタブの変更を残すと置き換え、先のタブの次の保存は知らせる", async () => {
    const { factory, first, second } = await conflictedSqlTabs();
    await second.keepMine();

    expect(await savedSql(factory)).toBe("select 'B'");
    first.setQuery("select 'A2'");
    expect(await first.save()).toBe("conflict");
  });

  it("選ぶ間に別のタブがもう一度保存していれば、もう一度知らせる", async () => {
    const { factory, first, second } = await conflictedSqlTabs();
    first.setQuery("select 'A2'");
    await first.save();
    await second.keepMine();

    expect(second.conflicted.getSnapshot()).toBe(true);
    expect(await savedSql(factory)).toBe("select 'A2'");
  });

  it("初期の状態に戻すのは、別のタブの SQL も消すと確認した後だけ消す", async () => {
    const { factory, second } = await conflictedSqlTabs();

    await expect(second.reset()).rejects.toBe(resetNeedsConfirm);
    expect(await savedSql(factory)).toBe("select 'A'");
    await second.reset({ discardOtherTabs: true });
    expect(await savedSql(factory)).toBeUndefined();
  });
});
