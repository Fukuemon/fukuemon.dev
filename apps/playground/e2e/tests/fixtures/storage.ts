import type { Page } from "@playwright/test";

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
