import type { SqlResponse } from "@fukuemon/sql-runtime";
import { describe, expect, it } from "vitest";

import { checkWrite, parseCommitted, parseWriteMark } from "./write-probe.logic";

const rows = (...values: unknown[][]): SqlResponse => ({
  results: [
    {
      fields: [],
      fieldTypes: [],
      rows: values,
      affectedRows: 0,
      totalRows: values.length,
      truncated: false,
    },
  ],
  ms: 1,
});

const failed: SqlResponse = { error: { message: "失敗" }, ms: 1 };

describe("parseWriteMark", () => {
  it("1 行目の 2 列を、次に振る ID と振られたかの印にする", () => {
    expect(parseWriteMark(rows(["741", true]))).toStrictEqual({ next: "741", assigned: true });
  });

  it("2 列目が true でないときは、振られていない扱いにする", () => {
    expect(parseWriteMark(rows([742, "t"]))).toStrictEqual({ next: "742", assigned: false });
  });

  it.each([
    ["実行できなかった", undefined],
    ["エラーを返した", failed],
    ["行が無い", rows()],
  ])("%s ときは undefined を返す", (_, response) => {
    expect(parseWriteMark(response)).toBeUndefined();
  });
});

describe("checkWrite", () => {
  const mark = (next: string, assigned = false) => ({ next, assigned });

  it.each([
    ["前の印が無い", undefined, mark("10")],
    ["後の印が無い", mark("10"), undefined],
    ["ID が振られたまま", mark("10"), mark("11", true)],
    ["ID が数でない", mark("x"), mark("11")],
    ["ID が負", mark("-1"), mark("11")],
    ["ID が戻った", mark("10"), mark("9")],
    ["進んだ ID が上限の 1000 を超える", mark("10"), mark("1011")],
  ])("%s ときは、変えた扱いにする", (_, start, after) => {
    expect(checkWrite(start, after, false)).toStrictEqual({ kind: "written" });
  });

  it("ID が進んでいないときは、印を変えない", () => {
    expect(checkWrite(mark("10"), mark("10"), false)).toStrictEqual({ kind: "unchanged" });
  });

  it("既に変えた扱いのときは、ID が進んでも走査しない", () => {
    expect(checkWrite(mark("10"), mark("12"), true)).toStrictEqual({ kind: "unchanged" });
  });

  it("進んだ ID の範囲を、前の ID から後の ID の 1 つ前まで走査する", () => {
    expect(checkWrite(mark("10"), mark("1010"), false)).toStrictEqual({
      kind: "scan",
      sql: "select exists (select 1 from generate_series(10::bigint, 1009::bigint) as x where pg_xact_status(x::text::xid8) is distinct from 'aborted')",
    });
  });
});

describe("parseCommitted", () => {
  it.each([true, false])("1 行目の 1 列目の %s を返す", (value) => {
    expect(parseCommitted(rows([value]))).toBe(value);
  });

  it.each([
    ["実行できなかった", undefined],
    ["エラーを返した", failed],
    ["真偽値でない値を返した", rows(["t"])],
  ])("%s ときは、安全側に true を返す", (_, response) => {
    expect(parseCommitted(response)).toBe(true);
  });
});
