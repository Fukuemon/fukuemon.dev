import { describe, expect, it } from "vitest";

import {
  formatCell,
  formatMs,
  formatResultSummary,
  formatTruncatedSummary,
  pageRange,
  tablePage,
} from "./result";

describe("formatMs", () => {
  it("小数第 1 位までのミリ秒にする", () => {
    expect(formatMs(12.345)).toBe("12.3 ms");
    expect(formatMs(0)).toBe("0.0 ms");
  });
});

describe("formatCell", () => {
  it.each([
    [null, "NULL"],
    [undefined, "NULL"],
    ["", ""],
    [42, "42"],
    [true, "true"],
    [10n, "10"],
    [new Date("2026-11-13T00:00:00Z"), "2026-11-13T00:00:00.000Z"],
    [new Date(Number.NaN), "Invalid Date"],
    [new Uint8Array([0, 255]), "\\x00ff"],
    [{ a: [1] }, '{"a":[1]}'],
    [[9223372036854775807n], '["9223372036854775807"]'],
  ])("%o を %s で出す", (value, expected) => {
    expect(formatCell(value)).toBe(expected);
  });
});

describe("pageRange", () => {
  it("指定したページの行の範囲を返す", () => {
    expect(pageRange(250, 100, 2)).toStrictEqual({ pages: 3, page: 2, start: 200, end: 250 });
  });

  it.each([
    ["最後より後のページ", 9, 2],
    ["負のページ", -1, 0],
  ])("%s は、端のページに寄せる", (_, page, expected) => {
    expect(pageRange(250, 100, page).page).toBe(expected);
  });

  it("行が無いときも、1 ページにする", () => {
    expect(pageRange(0, 100, 0)).toStrictEqual({ pages: 1, page: 0, start: 0, end: 0 });
  });
});

describe("tablePage", () => {
  it("1 ページの行を、結果の中の位置の key と、結果の先頭を 1 とする行の番号と、表に出す文字列と、数の列か NULL かの印にする", () => {
    const result = {
      fields: ["a", "a"],
      fieldTypes: [23, 25],
      rows: [
        [1, null],
        [2, "x"],
        [3, null],
      ],
      affectedRows: 3,
      totalRows: 3,
      truncated: false,
    };
    expect(tablePage(result, 2, 1)).toStrictEqual({
      pages: 2,
      page: 1,
      start: 2,
      end: 3,
      columns: [
        { key: "c0", name: "a", numeric: true },
        { key: "c1", name: "a", numeric: false },
      ],
      rows: [
        {
          key: "r2",
          number: 3,
          cells: [
            { key: "r2c0", text: "3", isNull: false },
            { key: "r2c1", text: "NULL", isNull: true },
          ],
        },
      ],
    });
  });
});

describe("formatResultSummary と formatTruncatedSummary", () => {
  it("文が 1 つのときは数を出さず、2 つ以上のときは数を出す", () => {
    expect([formatResultSummary(1, 8.4), formatResultSummary(2, 8.4)]).toStrictEqual([
      "8.4 ms で実行しました",
      "2 個の文を 8.4 ms で実行しました",
    ]);
  });

  it("省略した結果は、表示した行数と全体の行数を出す", () => {
    expect(formatTruncatedSummary(100_000, 200_000)).toBe(
      "先頭の 100,000 行を表示（全 200,000 行）",
    );
  });
});
