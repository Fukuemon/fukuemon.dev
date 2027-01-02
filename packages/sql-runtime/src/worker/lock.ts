/** DB のロックを取る Web Locks の操作。テストでは、同じ形の偽物を渡す。 */
export type LockManagerLike = {
  request: (
    name: string,
    options: { mode: "exclusive" } & ({ ifAvailable: true } | { signal: AbortSignal }),
    callback: (lock: unknown) => Promise<void> | void,
  ) => Promise<unknown>;
};

/** storageName の DB のロックの名前。 */
export const databaseLockName = (storageName: string) => `fukuemon-sql-runtime:${storageName}`;

/** 取ったロック。release を呼ぶと返す。ロック無しで開くときは release を持たない。 */
export type DatabaseLock = { release?: () => void };

/**
 * storageName の DB の排他のロックを取る。signal を渡さないときは空いていれば取り、渡すときは列に並んで空くのを待つ。
 * 取ったロックは、release を呼ぶか、ページが終わるまで持つ。
 * Web Locks が無いときと、要求が失敗したときは、ロック無しで開けるように release を持たない値を返し、失敗を console.error に残す。
 *
 * @param storageName - DB を保存する名前
 * @param locks - Web Locks。使えないブラウザでは undefined
 * @param signal - 列で待つのをやめる合図
 * @returns ほかがロックを持っていて取れないときと、signal で待つのをやめたときは undefined
 */
export function holdDatabaseLock(
  storageName: string,
  locks: LockManagerLike | undefined,
  signal?: AbortSignal,
): Promise<DatabaseLock | undefined> {
  return new Promise((resolve) => {
    const openUnlocked = (error: unknown) => {
      if (signal?.aborted) {
        resolve(undefined);
        return;
      }
      console.error("DB のロックを使えないので、ロック無しで開く", error);
      resolve({});
    };
    if (!locks) {
      openUnlocked(new Error("Web Locks が無い"));
      return;
    }
    try {
      locks
        .request(
          databaseLockName(storageName),
          { mode: "exclusive", ...(signal ? { signal } : { ifAvailable: true }) },
          (lock) => {
            if (lock === null) {
              resolve(undefined);
              return undefined;
            }
            // constraint: 返す Promise は、release を呼ぶまで解決しない。解決するとロックが返る
            return new Promise<void>((release) => resolve({ release }));
          },
        )
        .catch(openUnlocked);
    } catch (error) {
      openUnlocked(error);
    }
  });
}
