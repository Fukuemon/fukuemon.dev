import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { keepLastRows, runSql } from "./index";
import { readSchema } from "./schema";

let pg: PGlite;

beforeAll(async () => {
  pg = await PGlite.create();
  await pg.exec(`
    create table users (id serial primary key, name varchar(20) not null);
    create table todos (
      id integer generated always as identity primary key,
      user_id integer references users (id),
      title text not null
    );
    create table memberships (
      user_id integer references users (id),
      team text,
      primary key (user_id, team)
    );
    create table "Weird Name" ("select" int);
    create table empty_table ();
    create table parent (a int, b int, primary key (a, b));
    create table child (x int, y int, foreign key (y, x) references parent (b, a));
    create table pairs (a int, b int, primary key (a, b));
    create schema hidden;
    create table hidden.secret (id int);
    create table hidden.parents (id int primary key);
    create table parents (id int primary key);
    create table orphan (parent_id int references hidden.parents (id));
    create table nodes (id int primary key, parent_id int references nodes (id), owner_id int references users (id),
      foreign key (parent_id, owner_id) references pairs (a, b));
    create table measurements (id int, at date, primary key (id, at)) partition by range (at);
    create table measurements_2026 partition of measurements for values from ('2026-01-01') to ('2027-01-01');
    create table readings (m_id int, m_at date, foreign key (m_id, m_at) references measurements (id, at));
    create temp table scratch (x int);
  `);
});

afterAll(async () => {
  await pg.close();
});

const database = { run: async (sql: string) => keepLastRows(await runSql(pg, sql)) };

/** テーブルの OID の文。名前は search_path か、スキーマを付けた名前で引く。 */
const oidOf = async (name: string) =>
  (await pg.query<{ oid: string }>("select $1::regclass::oid::text as oid", [name])).rows[0]?.oid;

describe("readSchema", () => {
  it("search_path で見えるテーブルを名前の順に、列を定義の順に返す", async () => {
    const response = await readSchema(database);
    if ("error" in response) throw new Error(response.error.message);
    expect(response.schema.tables.map((table) => table.name)).toStrictEqual([
      "Weird Name",
      "child",
      "empty_table",
      "measurements",
      "memberships",
      "nodes",
      "orphan",
      "pairs",
      "parent",
      "parents",
      "readings",
      "scratch",
      "todos",
      "users",
    ]);
  });

  it("列の型、主キー、外部キー、NOT NULL を返す", async () => {
    const response = await readSchema(database);
    if ("error" in response) throw new Error(response.error.message);
    const todos = response.schema.tables.find((table) => table.name === "todos");
    expect(todos).toStrictEqual({
      name: "todos",
      identifier: "todos",
      oid: await oidOf("todos"),
      columns: [
        { name: "id", type: "integer", notNull: true, primaryKey: true, foreignKey: false },
        { name: "user_id", type: "integer", notNull: false, primaryKey: false, foreignKey: true },
        { name: "title", type: "text", notNull: true, primaryKey: false, foreignKey: false },
      ],
      foreignKeys: [
        {
          name: "todos_user_id_fkey",
          columns: ["user_id"],
          references: { table: "users", oid: await oidOf("users"), columns: ["id"] },
        },
      ],
    });
    const users = response.schema.tables.find((table) => table.name === "users");
    expect(users?.columns[1]).toStrictEqual({
      name: "name",
      type: "character varying(20)",
      notNull: true,
      primaryKey: false,
      foreignKey: false,
    });
  });

  it("主キーでも外部キーでもある列は、両方の印を持つ", async () => {
    const response = await readSchema(database);
    if ("error" in response) throw new Error(response.error.message);
    const memberships = response.schema.tables.find((table) => table.name === "memberships");
    expect(memberships?.columns[0]).toMatchObject({
      name: "user_id",
      primaryKey: true,
      foreignKey: true,
    });
  });

  it("複合の外部キーは、制約の列の順に参照先の列と対応させる", async () => {
    const response = await readSchema(database);
    if ("error" in response) throw new Error(response.error.message);
    const child = response.schema.tables.find((table) => table.name === "child");
    expect(child?.columns).toHaveLength(2);
    expect(child?.foreignKeys).toStrictEqual([
      {
        name: "child_y_x_fkey",
        columns: ["y", "x"],
        references: { table: "parent", oid: await oidOf("parent"), columns: ["b", "a"] },
      },
    ]);
  });

  it("列の無いテーブルも返し、引用符の要る名前は SQL に書く形も返す", async () => {
    const response = await readSchema(database);
    if ("error" in response) throw new Error(response.error.message);
    const tables = response.schema.tables;
    expect(tables.find((table) => table.name === "empty_table")?.columns).toStrictEqual([]);
    expect(tables.find((table) => table.name === "Weird Name")).toMatchObject({
      identifier: '"Weird Name"',
      columns: [{ name: "select" }],
    });
  });

  it("1 つの列が 2 つの外部キーに入るときも、列を 1 つにし、外部キーを制約ごとに返す", async () => {
    const response = await readSchema(database);
    if ("error" in response) throw new Error(response.error.message);
    const nodes = response.schema.tables.find((table) => table.name === "nodes");
    expect(nodes?.columns.map((column) => column.name)).toStrictEqual([
      "id",
      "parent_id",
      "owner_id",
    ]);
    expect(nodes?.foreignKeys).toStrictEqual([
      {
        name: "nodes_owner_id_fkey",
        columns: ["owner_id"],
        references: { table: "users", oid: await oidOf("users"), columns: ["id"] },
      },
      {
        name: "nodes_parent_id_fkey",
        columns: ["parent_id"],
        references: { table: "nodes", oid: await oidOf("nodes"), columns: ["id"] },
      },
      {
        name: "nodes_parent_id_owner_id_fkey",
        columns: ["parent_id", "owner_id"],
        references: { table: "pairs", oid: await oidOf("pairs"), columns: ["a", "b"] },
      },
    ]);
  });

  it("search_path の外のテーブルを参照する外部キーは、同じ名前の見えるテーブルと違う OID を返す", async () => {
    const response = await readSchema(database);
    if ("error" in response) throw new Error(response.error.message);
    const tables = response.schema.tables;
    const reference = tables.find((table) => table.name === "orphan")?.foreignKeys[0]?.references;
    expect(reference).toMatchObject({ table: "parents", oid: await oidOf("hidden.parents") });
    expect(reference?.oid).not.toBe(tables.find((table) => table.name === "parents")?.oid);
  });

  it("パーティションを参照する外部キーは、親のテーブルへの 1 つだけを返す", async () => {
    const response = await readSchema(database);
    if ("error" in response) throw new Error(response.error.message);
    const readings = response.schema.tables.find((table) => table.name === "readings");
    expect(readings?.foreignKeys.map((key) => key.references.table)).toStrictEqual([
      "measurements",
    ]);
  });

  it("DB が止まっているときは、run を呼ばずに error を返す", async () => {
    let called = false;
    const response = await readSchema({
      run: async () => {
        called = true;
        return { results: [], ms: 0 };
      },
      status: {
        subscribe: () => () => undefined,
        getSnapshot: () => ({ kind: "stopped", reason: "落ちた" }),
      },
    });
    expect(response).toStrictEqual({ error: { message: "落ちた" } });
    expect(called).toBe(false);
  });

  it("DB が error を返したときは、error を返す", async () => {
    const response = await readSchema({
      run: async () => ({ error: { message: "DB を起動していません" }, ms: 0 }),
    });
    expect(response).toStrictEqual({ error: { message: "DB を起動していません" } });
  });
});
