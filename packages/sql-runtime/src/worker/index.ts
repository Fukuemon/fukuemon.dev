import { type WorkerSqlDatabase, createWorkerDatabase } from "./database";

export type { LoadPhase, WorkerSqlDatabase } from "./database";

/** PGlite の idb:// の DB を、IndexedDB に置く名前。PGlite は、DB をマウントするパスを名前にする。 */
const indexedDbName = (storageName: string) => `/pglite/${storageName}`;

function deleteIndexedDb(storageName: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(indexedDbName(storageName));
    request.addEventListener("success", () => resolve());
    request.addEventListener("error", () => reject(request.error ?? new Error("DB を消せない")));
  });
}

/**
 * PGlite を Web Worker で動かす DB。PGlite の `.wasm` と `.data` は、load、run、exchange を呼ぶまで取得しない。
 * storageName を渡すと、DB を IndexedDB に保存し、初めて作ったときだけ初期データの SQL を実行する。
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
