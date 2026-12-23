import type { Page } from "@playwright/test";

/**
 * `html` の `data-season` を、`head` の inline script が書いた後に書き換える。開く前に呼ぶ。
 * 場面のバンドルは `load` の後に値を読むので、`DOMContentLoaded` で書き換える。
 */
export const overwriteSeason = (page: Page, value: string) =>
  page.addInitScript((season) => {
    addEventListener("DOMContentLoaded", () => {
      document.documentElement.dataset["season"] = season;
    });
  }, value);
