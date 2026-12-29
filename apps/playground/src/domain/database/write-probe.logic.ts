import type { SqlResponse } from "@fukuemon/sql-runtime";

/**
 * 書き込みでトランザクション ID が振られたかを読む SQL。次に振る ID と、開いているトランザクションに ID が振られているかを返す。
 * 実行の前後で次に振る ID が進んだときは、その範囲に aborted でない ID があるかを確認して確定した変更かを見分ける。
 */
export const WRITE_PROBE_SQL =
  "select pg_snapshot_xmax(pg_current_snapshot())::text, pg_current_xact_id_if_assigned() is not null";

/** pg_xact_status で 1 度に走査するトランザクション ID の上限。超えるときは安全側に確定した変更ありとみなす。 */
const MAX_XID_SCAN = 1000n;

const xactCommittedSql = (startId: bigint, endId: bigint) =>
  `select exists (select 1 from generate_series(${startId}::bigint, ${endId}::bigint) as x where pg_xact_status(x::text::xid8) is distinct from 'aborted')`;

/** WRITE_PROBE_SQL で読んだ印。next は次に振るトランザクション ID、assigned は開いているトランザクションに ID が振られているか。 */
export type WriteMark = { next: string; assigned: boolean };

/** 値がテキスト形式の 1 行から印を読む。行が無いときは undefined を返す。 */
export function parseWriteMarkRow(
  row: readonly (string | null)[] | undefined,
): WriteMark | undefined {
  return row && { next: String(row[0]), assigned: row[1] === "t" };
}

/** WRITE_PROBE_SQL の結果から印を読む。実行できなかったときと、行が無いときは undefined を返す。 */
export function parseWriteMark(response: SqlResponse | undefined): WriteMark | undefined {
  const row = response && "results" in response ? response.results[0]?.rows[0] : undefined;
  return row && { next: String(row[0]), assigned: row[1] === true };
}

/**
 * トランザクションを閉じた後に、DB を変えたかをどう決めるか。
 * written は変えた扱いにし、unchanged は印を変えず、scan は sql を実行して parseCommitted で決める。
 */
export type WriteCheck =
  | { kind: "written" }
  | { kind: "unchanged" }
  | { kind: "scan"; sql: string };

/**
 * 実行の前（トランザクションを開いた実行の前）の印と、閉じた後の印から、DB を変えたかの決め方を返す。
 * 印を読めないとき、ID が振られたままのとき、進んだ ID の範囲を決められないか上限を超えるときは、安全側に変えた扱いにする。
 * ID が進んでいないときと、既に変えた扱いのときは、印を変えない。
 */
export function checkWrite(
  start: WriteMark | undefined,
  after: WriteMark | undefined,
  written: boolean,
): WriteCheck {
  if (!start || !after || after.assigned) return { kind: "written" };
  if (after.next === start.next || written) return { kind: "unchanged" };
  let startId: bigint;
  let afterId: bigint;
  try {
    startId = BigInt(start.next);
    afterId = BigInt(after.next);
  } catch {
    return { kind: "written" };
  }
  if (startId < 0n || afterId <= startId || afterId - startId > MAX_XID_SCAN)
    return { kind: "written" };
  return { kind: "scan", sql: xactCommittedSql(startId, afterId - 1n) };
}

/** checkWrite が返した sql の結果から、aborted でない ID があるかを読む。読めないときは安全側に true を返す。 */
export function parseCommitted(response: SqlResponse | undefined): boolean {
  const value = response && "results" in response ? response.results[0]?.rows[0]?.[0] : undefined;
  return typeof value === "boolean" ? value : true;
}
/** checkWrite が返した sql の、テキスト形式の 1 行から、aborted でない ID があるかを読む。読めないときは安全側に true を返す。 */
export function parseCommittedRow(row: readonly (string | null)[] | undefined): boolean {
  return row?.[0] !== "f";
}
