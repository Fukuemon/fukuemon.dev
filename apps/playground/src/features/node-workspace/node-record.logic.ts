import { isSafeFilePath } from "@fukuemon/playground-project";
import type { RecordStamp, WorkspaceLoad } from "../../infrastructure/persistence/workspace";
import { BYTES_PER_MB, withoutExcludedFromSave } from "./save-rules.logic";

/** IndexedDB に保存する 1 件。作業ディレクトリのファイルの一式を、丸ごと置き換える。DB を使うプロジェクトでは、SQL のペインの入力欄の SQL も持つ。 */
export type NodeRecord = RecordStamp & { files: Record<string, string>; sql?: string };

/** 保存したレコードから読む SQL の上限（1 MB）。超えるか文字列でない SQL は、捨ててファイルだけを使う。 */
const MAX_SQL_BYTES = BYTES_PER_MB;

/** 保存したレコードの sql のうち、使えるもの。無いか形に合わないときは undefined を返す。 */
export function usableSql(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return new TextEncoder().encode(value).length > MAX_SQL_BYTES ? undefined : value;
}

/**
 * IndexedDB から読んだ値が、保存のレコードの形か。形でない値は、保存したファイルが無いときと同じに扱う。
 * パスは、プロジェクトの JSON と同じ規則で確かめる。WebContainers の mount に、作業ディレクトリの外を指すパスを渡さないためである。
 */
export function isNodeRecord(value: unknown): value is NodeRecord {
  if (typeof value !== "object" || value === null) return false;
  if (!("files" in value && "version" in value)) return false;
  const { files, version } = value;
  return (
    typeof version === "string" &&
    typeof files === "object" &&
    files !== null &&
    Object.entries(files).every(
      ([path, contents]) => isSafeFilePath(path) && typeof contents === "string",
    ) &&
    !hasFileAsDirectory(Object.keys(files))
  );
}

/** あるファイルのパスが、別のファイルのパスの途中のディレクトリになっているか（`a` と `a/b`）。そのファイルの一式は、作業ディレクトリに書けない。 */
export function hasFileAsDirectory(paths: readonly string[]): boolean {
  const files = new Set(paths);
  return paths.some((path) => {
    const parts = path.split("/");
    return parts.slice(1).some((_, i) => files.has(parts.slice(0, i + 1).join("/")));
  });
}

/**
 * IndexedDB から読んだ結果から、起動と保存に使うレコードを作る。形に合わない値は、保存したファイルが無いときと同じに扱う。
 * 保存しないファイルを除き、除いたファイルがあれば、除いた後のレコードを書き直す必要がある (apps/playground/adr/save-visitor-files.md)。
 * 形に合わない SQL は捨てるが、それだけでは書き直さない。次の保存で上書きする。
 */
export function readSavedRecord(saved: WorkspaceLoad<unknown>): {
  record: NodeRecord | undefined;
  needsRewrite: boolean;
} {
  if (saved.kind !== "saved" || !isNodeRecord(saved.record))
    return { record: undefined, needsRewrite: false };
  const { sql: savedSql, ...loaded } = saved.record;
  const files = withoutExcludedFromSave(loaded.files);
  const sql = usableSql(savedSql);
  return {
    record: { ...loaded, files, ...(sql !== undefined && { sql }) },
    needsRewrite: Object.keys(files).length !== Object.keys(loaded.files).length,
  };
}
