import type { PGliteInterface } from "@electric-sql/pglite";

/** 値が変わったことを知らせ、今の値を返す。画面は useSyncExternalStore で読む。getSnapshot は、値が変わるまで同じ参照を返す。 */
export type Store<T> = {
  subscribe: (onChange: () => void) => () => void;
  getSnapshot: () => T;
};

/** DB の稼働状態。異常終了や不正なメッセージで停止したときは `stopped` と理由を持つ。保存する DB をほかのタブが使っていて開けないときは `in-use`、使っていた DB を閉じてほかのタブに渡したときは `switched` である。 */
export type DatabaseStatus =
  | { kind: "ready" }
  | { kind: "stopped"; reason: string }
  | { kind: "in-use" }
  | { kind: "switched"; interrupted?: true };

/** SQL 実行や DB 操作の失敗を表す値。`code` は SQLSTATE、`position` は 1 始まりの文字位置。 */
export type SqlError = { message: string; code?: string; position?: number };

/** 1 つの SQL 文の実行結果。`MAX_ROWS` を超えたときは先頭だけを持ち、`truncated` が true になる。 */
export type SqlResult = {
  fields: readonly string[];
  /** 列ごとの Postgres の型の OID。fields と同じ順に並ぶ。 */
  fieldTypes: readonly number[];
  rows: readonly (readonly unknown[])[];
  affectedRows: number;
  totalRows: number;
  truncated: boolean;
};

/** `inTransaction` は、SQL ペインの実行後に、そのペインが開いたトランザクションが続いているときだけ true になる。 */
export type SqlResponse =
  | { results: readonly SqlResult[]; ms: number; inTransaction?: boolean }
  | { error: SqlError; ms: number; inTransaction?: boolean };

/** SQL を受け取って実行する DB。run は、SQL の失敗でも DB が止まっているときでも失敗せず、error を持つ値を返す。 */
export type SqlDatabase = {
  status: Store<DatabaseStatus>;
  run: (sql: string) => Promise<SqlResponse>;
};

/** ワイヤプロトコルの 1 つのメッセージへの応答。DB を読み込めないときと、PGlite が投げたときは error を持つ。 */
export type WireResponse = { message: Uint8Array } | { error: SqlError };

/**
 * Postgres のワイヤプロトコルのメッセージを受け、応答のバイト列を返す DB。`connection` は呼び出し側が接続ごとに振る ID。
 * `exchange` は失敗せず、`error` を持つ値を返す。`close` は接続が切れたことを知らせ、その接続で待機中の要求を捨て、開いたトランザクションを取り消す。
 */
export type WireProtocolDatabase = {
  exchange: (connection: string, message: Uint8Array) => Promise<WireResponse>;
  close: (connection: string) => void;
};

/** 1 つの結果セットで返す行数の上限。超えた分は切り捨て、`SqlResult.truncated` を true にする。 */
export const MAX_ROWS = 100_000;

const isArrayRow = (row: unknown): row is unknown[] => Array.isArray(row);

/**
 * PGlite で SQL を実行し、文ごとの結果を返す。
 * 複数の文は 1 回の simple query で送るので、Postgres が 1 つの暗黙のトランザクションとして扱い、1 つが失敗すると全部を取り消す。
 * 1 つの結果が MAX_ROWS 行を超えるときは、先頭の MAX_ROWS 行だけを返す。
 * PGlite が配列でない行を返したときも、SQL の失敗と同じ error を返す。
 * 失敗したときは ROLLBACK を実行する。SQL 内の BEGIN で始めたトランザクションが失敗したまま残ると、次の SQL がすべて失敗するため。
 * json と jsonb のセルを桁を落とさず文字列で受けるには、`withLosslessJson` を通した PGlite を渡す。
 *
 * @param pg - `exec` を持つ PGlite インスタンス
 * @param sql - 実行する SQL 文字列
 * @param now - 実行時間の計測に使う現在時刻（ms）を返す関数
 * @returns 文ごとの結果または失敗と経過時間（ms）
 * @example
 * const response = await runSql(pg, "select 1 as n;");
 * if ("results" in response) console.log(response.results[0]?.rows);
 */
export async function runSql(
  pg: Pick<PGliteInterface, "exec">,
  sql: string,
  now: () => number = () => performance.now(),
): Promise<SqlResponse> {
  const started = now();
  try {
    const results = await pg.exec(sql, { rowMode: "array" });
    return {
      results: results.map((result) => {
        const rows: unknown[] = result.rows;
        if (!rows.every(isArrayRow)) throw new Error("PGlite が配列でない行を返しました");
        return {
          fields: result.fields.map((field) => field.name),
          fieldTypes: result.fields.map((field) => field.dataTypeID),
          rows: rows.length > MAX_ROWS ? rows.slice(0, MAX_ROWS) : rows,
          affectedRows: result.rowCount ?? 0,
          totalRows: rows.length,
          truncated: rows.length > MAX_ROWS,
        };
      }),
      ms: now() - started,
    };
  } catch (error) {
    const response = { error: toSqlError(error), ms: now() - started };
    // トランザクションの外では、ROLLBACK は警告だけを出して何もしない
    await pg.exec("rollback").catch(() => undefined);
    return response;
  }
}

/**
 * 最後の文以外の結果から行を除く。画面には最後の文の結果だけを出すため、Web Worker から送る量を減らす。
 *
 * @param response - `runSql` が返した応答
 * @returns 最後の結果以外の `rows` を空配列にした応答。`error` のときはそのまま返す
 * @example
 * const trimmed = keepLastRows(await runSql(pg, "select 1; select 2;"));
 */
export function keepLastRows(response: SqlResponse): SqlResponse {
  if ("error" in response) return response;
  const last = response.results.length - 1;
  return {
    ...response,
    results: response.results.map((result, index) =>
      index === last ? result : { ...result, rows: [] },
    ),
  };
}

/**
 * 捕捉した未知の値を `SqlError` に正規化する。`Error` が持つ SQLSTATE（`code`）はそのまま、位置（`position`）は数値にして引き継ぐ。
 *
 * @param error - `catch` で受けた例外や値
 * @returns 正規化した `SqlError`
 * @example
 * toSqlError(Object.assign(new Error("syntax error"), { code: "42601", position: "8" }));
 * // => { message: "syntax error", code: "42601", position: 8 }
 */
export function toSqlError(error: unknown): SqlError {
  if (!(error instanceof Error)) return { message: String(error) };
  const code = "code" in error ? error.code : undefined;
  const position = "position" in error ? error.position : undefined;
  const at = typeof position === "string" ? Number.parseInt(position, 10) : Number.NaN;
  return {
    message: error.message,
    ...(typeof code === "string" && { code }),
    ...(Number.isFinite(at) && { position: at }),
  };
}

export {
  type DatabaseSchema,
  type ForeignKey,
  type SchemaColumn,
  type SchemaResponse,
  type SchemaTable,
  readSchema,
} from "./schema";
