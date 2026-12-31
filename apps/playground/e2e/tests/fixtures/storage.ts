import type { Locator, Page } from "@playwright/test";

/** 開いたままの画面で、これ以降の書き込みの完了を知らせなくする。保存待ちのままになる。 */
export const holdStorage = (page: Page) =>
  page.evaluate(() => {
    const listen = IDBTransaction.prototype.addEventListener;
    IDBTransaction.prototype.addEventListener = function (
      this: IDBTransaction,
      type: string,
      listener: EventListenerOrEventListenerObject,
    ) {
      if (type !== "complete") listen.call(this, type, listener);
    };
  });

/** IndexedDB を壊して開く。put は書き込みだけを失敗させ、open は開くことから失敗させる。 */
export const breakStorage = (page: Page, broken: "put" | "open") =>
  page.addInitScript((target) => {
    const fail = () => {
      throw new DOMException("broken", "UnknownError");
    };
    if (target === "put") IDBObjectStore.prototype.put = fail;
    else IDBFactory.prototype.open = fail;
  }, broken);

/** 書き込みを、repairStorage を呼ぶまで失敗させる。 */
export const breakStorageUntilRepaired = (page: Page) =>
  page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (
      this: IDBObjectStore,
      value: unknown,
      key?: IDBValidKey,
    ) {
      if (document.body.dataset["storageRepaired"] !== "true") {
        throw new DOMException("broken", "UnknownError");
      }
      return put.call(this, value, key);
    };
  });

/** breakStorageUntilRepaired で失敗させた書き込みを、この本文のページで通す。 */
export const repairStorage = (body: Locator) =>
  body.evaluate((element) => {
    element.dataset["storageRepaired"] = "true";
  });

/** localStorage への書き込みを失敗させて開く。 */
export const breakPreferences = (page: Page) =>
  page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("broken", "QuotaExceededError");
    };
  });

/** key の保存したレコードから、path のファイルを消す。開いたままの画面の保存に書き戻されないように、保存が済んでから呼ぶ。 */
export const removeSavedFile = (page: Page, key: string, path: string) =>
  page.evaluate(
    async ([recordKey, filePath]) => {
      const done = <T>(request: IDBRequest<T>) =>
        new Promise<T>((resolve, reject) => {
          request.addEventListener("success", () => resolve(request.result));
          request.addEventListener("error", () => reject(request.error));
        });
      const database = await done(indexedDB.open("fukuemon-playground"));
      const store = database.transaction("workspaces", "readwrite").objectStore("workspaces");
      const record = await done<unknown>(store.get(recordKey));
      const hasFiles = (value: unknown): value is { files: Record<string, string> } =>
        typeof value === "object" && value !== null && "files" in value;
      if (!hasFiles(record)) throw new Error("保存したレコードが無い");
      delete record.files[filePath];
      await done(store.put(record, recordKey));
      database.close();
    },
    [key, path] as const,
  );
