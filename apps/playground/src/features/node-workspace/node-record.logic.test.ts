import { describe, expect, it } from "vitest";

import { hasFileAsDirectory, isNodeRecord, readSavedRecord, usableSql } from "./node-record.logic";
import { BYTES_PER_MB } from "./save-rules.logic";

describe("usableSql", () => {
  it("1 MB までの文字列は、そのまま返す", () => {
    expect(usableSql("select 1;")).toBe("select 1;");
    expect(usableSql("a".repeat(BYTES_PER_MB))).toHaveLength(BYTES_PER_MB);
  });

  it("1 MB を超える文字列は捨てる", () => {
    expect(usableSql("a".repeat(BYTES_PER_MB + 1))).toBeUndefined();
  });

  it("文字の数でなく、UTF-8 のバイトの数で上限を比べる", () => {
    expect(usableSql("あ".repeat(BYTES_PER_MB / 2))).toBeUndefined();
  });

  it.each([undefined, null, 1, {}])("文字列でない値 %s は捨てる", (value) => {
    expect(usableSql(value)).toBeUndefined();
  });
});

describe("hasFileAsDirectory", () => {
  it.each([
    ["途中のディレクトリと同じパスのファイルがある", ["a", "a/b"], true],
    ["深い階層の途中のディレクトリと同じパスのファイルがある", ["src/lib/x.js", "src/lib"], true],
    ["名前の前の部分だけが同じ", ["a", "ab/c"], false],
    ["ディレクトリが重ならない", ["a/b", "a/c", "d"], false],
    ["ファイルが無い", [], false],
  ])("%s", (_, paths, expected) => {
    expect(hasFileAsDirectory(paths)).toBe(expected);
  });
});

describe("isNodeRecord", () => {
  it("バージョンと、規則に合うパスと文字列の中身を持つ値を、レコードとみなす", () => {
    expect(isNodeRecord({ files: { "index.js": "a", "src/b.js": "b" }, version: "v1" })).toBe(true);
  });

  it.each([
    ["null", null],
    ["文字列", "files"],
    ["バージョンが無い", { files: { "index.js": "a" } }],
    ["バージョンが文字列でない", { files: { "index.js": "a" }, version: 1 }],
    ["ファイルが無い", { version: "v1" }],
    ["ファイルが null", { files: null, version: "v1" }],
    ["中身が文字列でない", { files: { "index.js": 1 }, version: "v1" }],
    ["作業ディレクトリの外を指すパス", { files: { "../a.js": "a" }, version: "v1" }],
    ["ファイルとディレクトリが同じパス", { files: { a: "1", "a/b": "2" }, version: "v1" }],
  ])("%s の値は、レコードとみなさない", (_, value) => {
    expect(isNodeRecord(value)).toBe(false);
  });
});

describe("readSavedRecord", () => {
  const record = { files: { "index.js": "a" }, version: "v1", savedAt: 1 };

  it.each([
    ["保存したファイルが無い", { kind: "empty" } as const],
    ["IndexedDB を読めない", { kind: "unavailable" } as const],
  ])("%s ときは、レコードを返さない", (_, saved) => {
    expect(readSavedRecord(saved)).toEqual({ record: undefined, needsRewrite: false });
  });

  it("形に合わない値は、保存したファイルが無いときと同じに扱う", () => {
    expect(
      readSavedRecord({ kind: "saved", record: { ...record, files: { "../a.js": "a" } } }),
    ).toEqual({ record: undefined, needsRewrite: false });
  });

  it("保存しないファイルが無いときは、書き直さない", () => {
    expect(readSavedRecord({ kind: "saved", record })).toEqual({ record, needsRewrite: false });
  });

  it("保存しないファイルを除き、除いたときは書き直す", () => {
    const saved = {
      ...record,
      files: { "index.js": "a", ".env": "SECRET=1", "node_modules/x/index.js": "x" },
    };
    expect(readSavedRecord({ kind: "saved", record: saved })).toEqual({
      record,
      needsRewrite: true,
    });
  });

  it("使える SQL は残す", () => {
    expect(readSavedRecord({ kind: "saved", record: { ...record, sql: "select 1;" } })).toEqual({
      record: { ...record, sql: "select 1;" },
      needsRewrite: false,
    });
  });

  it("形に合わない SQL は捨てるが、それだけでは書き直さない", () => {
    const saved = { ...record, sql: 1 } as unknown as typeof record;
    expect(readSavedRecord({ kind: "saved", record: saved })).toEqual({
      record,
      needsRewrite: false,
    });
  });
});
