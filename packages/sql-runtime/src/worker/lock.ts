/** DB のロックを取る Web Locks の操作。テストでは、同じ形の偽物を渡す。 */
export type LockManagerLike = {
  request: (
    name: string,
    options: { mode: "exclusive"; ifAvailable: true },
    callback: (lock: unknown) => Promise<void> | void,
  ) => Promise<unknown>;
};

/** storageName の DB のロックの名前。 */
export const databaseLockName = (storageName: string) => `fukuemon-sql-runtime:${storageName}`;

/**
 * storageName の DB の排他のロックを、空いていれば取る。取ったロックは返さず、ページが終わるまで持つ。
 * Web Locks が無いときと、要求が失敗したときは、ロック無しで開けるように true を返し、失敗を console.error に残す。
 *
 * @param storageName - DB を保存する名前
 * @param locks - Web Locks。使えないブラウザでは undefined
 * @returns ほかがロックを持っているときは false
 */
export function holdDatabaseLock(
  storageName: string,
  locks: LockManagerLike | undefined,
): Promise<boolean> {
  return new Promise((resolve) => {
    const openUnlocked = (error: unknown) => {
      console.error("DB のロックを使えないので、ロック無しで開く", error);
      resolve(true);
    };
    if (!locks) {
      openUnlocked(new Error("Web Locks が無い"));
      return;
    }
    try {
      locks
        .request(
          databaseLockName(storageName),
          { mode: "exclusive", ifAvailable: true },
          (lock) => {
            resolve(lock !== null);
            // constraint: 返す Promise を解決しないことで、ロックをページが終わるまで持つ
            return lock === null ? undefined : new Promise<void>(() => undefined);
          },
        )
        .catch(openUnlocked);
    } catch (error) {
      openUnlocked(error);
    }
  });
}
