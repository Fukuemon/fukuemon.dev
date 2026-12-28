import type { Page } from "@playwright/test";

/** IndexedDB を壊して開く。put は書き込みだけを失敗させ、open は開くことから失敗させる。 */
export const breakStorage = (page: Page, broken: "put" | "open") =>
  page.addInitScript((target) => {
    const fail = () => {
      throw new DOMException("broken", "UnknownError");
    };
    if (target === "put") IDBObjectStore.prototype.put = fail;
    else IDBFactory.prototype.open = fail;
  }, broken);
