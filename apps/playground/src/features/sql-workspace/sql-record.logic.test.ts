import { describe, expect, it } from "vitest";

import { isSqlRecord } from "./sql-record.logic";

describe("isSqlRecord", () => {
  it("文字列の sql と version を持つ値を、保存のレコードとみなす", () => {
    expect(isSqlRecord({ sql: "select 1;", version: "v1", savedAt: 1 })).toBe(true);
  });

  it.each([
    ["null", null],
    ["文字列", "select 1;"],
    ["文字列でない sql", { sql: 1, version: "v1" }],
    ["文字列でない version", { sql: "select 1;", version: 1 }],
    ["sql が無い値", { version: "v1" }],
  ])("%s は、保存のレコードとみなさない", (_, value) => {
    expect(isSqlRecord(value)).toBe(false);
  });
});
