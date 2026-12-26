import { type PGliteInterface, types } from "@electric-sql/pglite";

type Database = Pick<PGliteInterface, "exec">;

const text: types.Parser = (value) => value;

/** 要素の `"` を `\"` にエスケープして出さないために、配列を 1 つの文字列にする。NULL の要素は null と書く。 */
const joinElements = (elements: unknown): string =>
  `[${[elements]
    .flat(1)
    .map((item) => (Array.isArray(item) ? joinElements(item) : String(item ?? "null")))
    .join(", ")}]`;

const arrayAsText: types.Parser = (value) => joinElements(types.arrayParser(value, text, 0));

const JSON_ARRAY = 199;
const JSONB_ARRAY = 3807;

// PGlite の既定は、json と jsonb を JSON.parse する。安全な整数の範囲を超える値は、桁を落とす
const PARSERS = {
  [types.JSON]: text,
  [types.JSONB]: text,
  [JSON_ARRAY]: arrayAsText,
  [JSONB_ARRAY]: arrayAsText,
};

/**
 * json と jsonb の値を、パースせず、Postgres が返す文字列のまま返す PGlite にする。
 * 結果の表は、文字列をそのまま出すので、`9007199254740993` のような大きな整数の桁が落ちない。
 *
 * @param pg - `exec` を持つ PGlite インスタンス
 * @returns json と jsonb のパーサーを文字列のまま返すものへ差し替えた `exec` ラッパー
 */
export function withLosslessJson(pg: Database): Database {
  return {
    exec: (sql, options) =>
      pg.exec(sql, { ...options, parsers: { ...PARSERS, ...options?.parsers } }),
  };
}
