import { type WorkerSqlDatabase, createWorkerDatabase } from "./database";

export type { LoadPhase, WorkerSqlDatabase } from "./database";
export { IN_USE, STOPPED } from "./database";
export type { ProbeRow } from "./handler";
export { lastTransactionStatus } from "./handler";

/** PGlite の idb:// の DB を、IndexedDB に置く名前。PGlite は、DB をマウントするパスを名前にする。 */
export const indexedDbName = (storageName: string) => `/pglite/${storageName}`;

/** ほかのタブが同じ IndexedDB を開いていて `clear` がブロックされたときのエラーメッセージ。 */
export const DELETE_BLOCKED =
  "ほかのタブが同じ DB を開いているので、DB を消せませんでした。ほかのタブを閉じてから、もう一度試してください";

/** IndexedDB の DB を消す。ほかのタブが DB を開いていて止められたときは、DELETE_BLOCKED で失敗する。 */
function deleteIndexedDb(storageName: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(indexedDbName(storageName));
    request.addEventListener("success", () => resolve());
    request.addEventListener("error", () => reject(request.error ?? new Error("DB を消せない")));
    // limit: IndexedDB は、止められた削除の要求を取り消せない。ほかのタブが DB を閉じた後に、DB が消える
    request.addEventListener("blocked", () => reject(new Error(DELETE_BLOCKED)));
  });
}

/**
 * PGlite を Web Worker で動かす DB。PGlite の `.wasm` と `.data` は、load、run、exchange を呼ぶまで取得しない。
 * storageName を渡すと、DB を IndexedDB に保存し、初めて作ったときだけ初期データの SQL を実行する。
 *
 * @param options - 初期データの SQL と、IndexedDB に保存するときの名前
 * @returns ブラウザの Web Worker で動く DB インスタンス
 * @example
 * const database = createBrowserDatabase({
 *   initialSql: "create table items (id int primary key);",
 * });
 * const response = await database.run("select * from items;");
 */
export function createBrowserDatabase({
  initialSql,
  storageName,
}: { initialSql?: string; storageName?: string } = {}): WorkerSqlDatabase {
  return createWorkerDatabase({
    createWorker: () => new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
    ...(initialSql !== undefined && { initialSql }),
    ...(storageName !== undefined && { storageName, deleteStorage: deleteIndexedDb }),
  });
}
