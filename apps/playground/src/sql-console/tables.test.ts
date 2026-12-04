import type { DatabaseSchema } from "@fukuemon/sql-runtime";
import { describe, expect, it } from "vitest";

import { appendSelect, nextSchemaState, rememberSchema, rememberedSchema } from "./tables";

describe("appendSelect", () => {
  it.each([
    ["入力欄が空のときは、その文だけにする", "", "SELECT * FROM todos LIMIT 100"],
    ["空白だけのときも、その文だけにする", "  \n", "SELECT * FROM todos LIMIT 100"],
    ["文があるときは、末尾に改行して足す", "SELECT 1;", "SELECT 1;\nSELECT * FROM todos LIMIT 100"],
    [
      "改行で終わるときは、改行を重ねずに足す",
      "SELECT 1;\n",
      "SELECT 1;\nSELECT * FROM todos LIMIT 100",
    ],
  ])("%s", (_, query, expected) => {
    expect(appendSelect(query, "todos")).toBe(expected);
  });

  it("引用符で囲んだ名前を、そのまま入れる", () => {
    expect(appendSelect("", '"Weird Name"')).toBe('SELECT * FROM "Weird Name" LIMIT 100');
  });
});

describe("nextSchemaState", () => {
  const schema: DatabaseSchema = { tables: [] };

  it("読めたときは、読めたスキーマにする", () => {
    expect(nextSchemaState({ kind: "loading" }, { schema })).toStrictEqual({
      kind: "loaded",
      schema,
    });
  });

  it("読めなかったときは、前に読めたスキーマを残す", () => {
    const previous = { kind: "loaded", schema } as const;
    expect(nextSchemaState(previous, { error: { message: "x" } })).toBe(previous);
  });

  it("前に読めたスキーマが無くて読めなかったときは、failed にする", () => {
    expect(nextSchemaState({ kind: "loading" }, { error: { message: "x" } })).toStrictEqual({
      kind: "failed",
    });
  });
});

describe("rememberSchema", () => {
  const schema: DatabaseSchema = { tables: [] };

  it("一覧を閉じて作り直した後に読めなかったときも、前に読めた一覧を残す", () => {
    const owner = {};
    rememberSchema(owner, { schema });
    expect(rememberedSchema(owner)).toStrictEqual({ kind: "loaded", schema });
    expect(rememberSchema(owner, { error: { message: "DB が止まった" } })).toStrictEqual({
      kind: "loaded",
      schema,
    });
  });

  it("owner が違えば、別の一覧として覚える", () => {
    rememberSchema({}, { schema });
    expect(rememberedSchema({})).toStrictEqual({ kind: "loading" });
  });
});
