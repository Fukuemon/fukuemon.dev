import type { RecordStamp } from "../../infrastructure/persistence/workspace";

/** IndexedDB に保存する 1 件。入力欄の SQL を、変えるたびに丸ごと置き換える。 */
export type SqlRecord = RecordStamp & { sql: string };

/** IndexedDB から読んだ値が、保存のレコードの形か。形でない値は、保存した SQL が無いときと同じに扱う。 */
export function isSqlRecord(value: unknown): value is SqlRecord {
  if (typeof value !== "object" || value === null) return false;
  if (!("sql" in value && "version" in value)) return false;
  const { sql, version } = value;
  return typeof sql === "string" && typeof version === "string";
}
