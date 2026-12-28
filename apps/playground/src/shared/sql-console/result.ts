import type { SqlResult } from "@fukuemon/sql-runtime";

const PAGE_SIZE_SMALL = 10;
const PAGE_SIZE_MEDIUM = 50;
const PAGE_SIZE_LARGE = 100;
const PAGE_SIZE_MAX = 500;

const INT2_OID = 21;
const INT4_OID = 23;
const INT8_OID = 20;
const NUMERIC_OID = 1700;
const REAL_OID = 700;
const DOUBLE_PRECISION_OID = 701;

const HEX_RADIX = 16;
const HEX_DIGITS_PER_BYTE = 2;

/** 結果の表で選べる、1 ページの行の数。 */
export const PAGE_SIZES = [
  PAGE_SIZE_SMALL,
  PAGE_SIZE_MEDIUM,
  PAGE_SIZE_LARGE,
  PAGE_SIZE_MAX,
] as const;
/** 1 ページの行の数。`PAGE_SIZES` のどれかである。 */
export type PageSize = (typeof PAGE_SIZES)[number];
/** 開いた直後の 1 ページの行の数。 */
export const DEFAULT_PAGE_SIZE: PageSize = 100;

/** かかった時間のミリ秒を、小数第 1 位までの表示にする。 */
export const formatMs = (value: number) => `${value.toFixed(1)} ms`;

/** SQL の実行結果の見出しの文を返す。文が 1 つのときは数を出さない。 */
export const formatResultSummary = (statementCount: number, ms: number) =>
  `${statementCount === 1 ? "" : `${statementCount} 個の文を `}${formatMs(ms)} で実行しました`;

/** 行を省略した結果の見出しに添える文を返す。 */
export const formatTruncatedSummary = (shownRows: number, totalRows: number) =>
  `先頭の ${shownRows.toLocaleString()} 行を表示（全 ${totalRows.toLocaleString()} 行）`;

/** 右にそろえる数の型の OID。int2、int4、int8、numeric、real、double precision である。 */
const NUMERIC_TYPES = new Set([
  INT2_OID,
  INT4_OID,
  INT8_OID,
  NUMERIC_OID,
  REAL_OID,
  DOUBLE_PRECISION_OID,
]);

/** 結果の 1 つのセルを、表に出す文字列にする。NULL と空の文字列を見分けられるようにする。 */
export function formatCell(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (value instanceof Date)
    return Number.isNaN(value.getTime()) ? "Invalid Date" : value.toISOString();
  if (value instanceof Uint8Array) {
    return `\\x${Array.from(value, (byte) => byte.toString(HEX_RADIX).padStart(HEX_DIGITS_PER_BYTE, "0")).join("")}`;
  }
  if (typeof value === "object") {
    // 安全な整数の範囲の外の int8 は bigint で届き、JSON.stringify は bigint で投げる
    return JSON.stringify(value, (_, item: unknown) =>
      typeof item === "bigint" ? item.toString() : item,
    );
  }
  return String(value);
}

/** 行の数とページの大きさから、ページの数と、指定したページの行の範囲を返す。範囲の外のページは、端のページに寄せる。 */
export function pageRange(totalRows: number, pageSize: number, page: number) {
  const pages = Math.max(1, Math.ceil(totalRows / pageSize));
  const current = Math.min(Math.max(page, 0), pages - 1);
  return {
    pages,
    page: current,
    start: current * pageSize,
    end: Math.min(totalRows, (current + 1) * pageSize),
  };
}

/**
 * 結果の 1 ページを、表に出す列と行にする。行と列は ID を持たないので、結果の中の位置を key にする。行の number は、結果の先頭を 1 とする行の番号である。
 * 結果は実行のたびに作り直し、表も作り直すので、位置の key で行が入れ替わることは無い。
 */
export function tablePage(result: SqlResult, pageSize: number, page: number) {
  const range = pageRange(result.rows.length, pageSize, page);
  return {
    ...range,
    columns: result.fields.map((name, column) => ({
      key: `c${column}`,
      name,
      numeric: NUMERIC_TYPES.has(result.fieldTypes[column] ?? 0),
    })),
    rows: result.rows.slice(range.start, range.end).map((row, offset) => {
      const key = `r${range.start + offset}`;
      return {
        key,
        number: range.start + offset + 1,
        cells: row.map((value, column) => ({
          key: `${key}c${column}`,
          text: formatCell(value),
          isNull: value === null || value === undefined,
        })),
      };
    }),
  };
}
