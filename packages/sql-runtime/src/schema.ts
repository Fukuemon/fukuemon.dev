import type { SqlDatabase, SqlError, SqlResult } from "./index";

/** テーブルに含まれる 1 つの列の定義。 */
export type SchemaColumn = {
  name: string;
  /** `format_type` の文。`character varying(20)` のように、長さと精度を含む。 */
  type: string;
  notNull: boolean;
  primaryKey: boolean;
  /** 外部キーの制約のどれかに含まれるか。参照先は、テーブルの foreignKeys にある。 */
  foreignKey: boolean;
};

/** テーブルに設定された 1 つの外部キー制約。 */
export type ForeignKey = {
  name: string;
  /** 参照する側の列。複合キーでは、制約の列の順に並ぶ。 */
  columns: readonly string[];
  /** 参照先のテーブルと列。columns と同じ順に並ぶ。oid は参照先のテーブルの OID で、別のスキーマの同じ名前のテーブルと見分けるのに使う。 */
  references: { table: string; oid: string; columns: readonly string[] };
};

/** `search_path` から見える 1 つのテーブルの定義と制約。 */
export type SchemaTable = {
  name: string;
  /** テーブルの OID の文。外部キーの参照先の references.oid と比べて、同じテーブルかを決める。 */
  oid: string;
  /** SQL に書くときの名前。大文字や予約語を含む名前は、二重引用符で囲む。 */
  identifier: string;
  columns: readonly SchemaColumn[];
  foreignKeys: readonly ForeignKey[];
};

/** `readSchema` が返すテーブル一覧。テーブルは名前の昇順に並ぶ。 */
export type DatabaseSchema = { tables: readonly SchemaTable[] };

/** `readSchema` の戻り値。取得できたスキーマ、または失敗時の `SqlError` を持つ。 */
export type SchemaResponse = { schema: DatabaseSchema } | { error: SqlError };

/**
 * search_path で見えるテーブルと列を、列ごとに 1 行で返す。列が外部キーの複数の制約に含まれるときは、制約ごとに行を分ける。
 * 列の無いテーブルも残すため、列は LEFT JOIN で結ぶ。1 つの文にするのは、Web Worker が最後の文の行だけを返すためである。
 */
const SCHEMA_SQL = `select c.relname, quote_ident(c.relname), a.attname, format_type(a.atttypid, a.atttypmod), a.attnotnull,
  exists (select 1 from pg_constraint p where p.conrelid = c.oid and p.contype = 'p' and a.attnum = any (p.conkey)),
  f.conname, rc.relname, ra.attname, f.n, c.oid::text, f.confrelid::text
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
left join lateral (
  select k.conname, k.confrelid, k.ref, k.n
  from (select f.conname, f.confrelid, u.col, u.ref, u.n
    from pg_constraint f, unnest(f.conkey, f.confkey) with ordinality as u(col, ref, n)
    where f.conrelid = c.oid and f.contype = 'f' and f.conparentid = 0) k
  where k.col = a.attnum
) f on true
left join pg_class rc on rc.oid = f.confrelid
left join pg_attribute ra on ra.attrelid = f.confrelid and ra.attnum = f.ref
where c.relkind in ('r', 'p') and not c.relispartition and pg_table_is_visible(c.oid)
  and n.nspname <> 'information_schema' and (n.nspname !~ '^pg_' or n.oid = pg_my_temp_schema())
order by c.relname, a.attnum, f.conname`;

const text = (value: unknown) => (typeof value === "string" ? value : undefined);

/** SCHEMA_SQL の結果を、テーブルごとにまとめる。テーブルは名前の順、列は定義の順、外部キーは制約の名前の順に並ぶ。 */
function parseSchema(result: Pick<SqlResult, "rows">): DatabaseSchema {
  type Building = {
    table: SchemaTable & { columns: SchemaColumn[]; foreignKeys: ForeignKey[] };
    keys: Map<
      string,
      { columns: [number, string][]; table: string; oid: string; refs: [number, string][] }
    >;
  };
  const tables = new Map<string, Building>();
  for (const row of result.rows) {
    const [
      name,
      identifier,
      column,
      type,
      notNull,
      primaryKey,
      key,
      refTable,
      refColumn,
      order,
      oid,
      refOid,
    ] = row;
    const tableName = text(name);
    if (tableName === undefined) continue;
    let building = tables.get(tableName);
    if (!building) {
      building = {
        table: {
          name: tableName,
          identifier: text(identifier) ?? tableName,
          oid: text(oid) ?? "",
          columns: [],
          foreignKeys: [],
        },
        keys: new Map(),
      };
      tables.set(tableName, building);
    }
    const columnName = text(column);
    if (columnName === undefined) continue;
    const keyName = text(key);
    const last = building.table.columns.at(-1);
    if (last?.name !== columnName) {
      building.table.columns.push({
        name: columnName,
        type: text(type) ?? "",
        notNull: notNull === true,
        primaryKey: primaryKey === true,
        foreignKey: keyName !== undefined,
      });
    }
    const referenced = text(refTable);
    const referencedColumn = text(refColumn);
    if (keyName === undefined || referenced === undefined || referencedColumn === undefined)
      continue;
    const position = Number(order);
    const entry = building.keys.get(keyName) ?? {
      columns: [],
      table: referenced,
      oid: text(refOid) ?? "",
      refs: [],
    };
    entry.columns.push([position, columnName]);
    entry.refs.push([position, referencedColumn]);
    building.keys.set(keyName, entry);
  }
  const ordered = (pairs: [number, string][]) =>
    [...pairs].sort((a, b) => a[0] - b[0]).map(([, value]) => value);
  return {
    tables: [...tables.values()].map(({ table, keys }) => ({
      ...table,
      foreignKeys: [...keys]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([keyName, entry]) => ({
          name: keyName,
          columns: ordered(entry.columns),
          references: { table: entry.table, oid: entry.oid, columns: ordered(entry.refs) },
        })),
    })),
  };
}

/**
 * DB のスキーマを読む。SQL の実行と同じ列に並ぶので、Node の接続がトランザクションを開いている間は待ち、待ちきれないと error を返す。
 * 読めないときも失敗せず、error を持つ値を返す。DB が止まっているときは、run を呼ばずに error を返す。Web Worker で動かす DB は、run を呼ぶと止まった Web Worker を作り直すためである。
 *
 * @param database - `run` と任意の `status` を持つ SQL データベース
 * @returns スキーマのテーブル一覧、または失敗時の `SqlError`
 * @example
 * const res = await readSchema(database);
 * if ("schema" in res) console.log(res.schema.tables);
 */
export async function readSchema(
  database: Pick<SqlDatabase, "run"> & Partial<Pick<SqlDatabase, "status">>,
): Promise<SchemaResponse> {
  const status = database.status?.getSnapshot();
  if (status?.kind === "stopped") return { error: { message: status.reason } };
  const response = await database.run(SCHEMA_SQL);
  if ("error" in response) return { error: response.error };
  const result = response.results.at(-1);
  return { schema: result ? parseSchema(result) : { tables: [] } };
}
