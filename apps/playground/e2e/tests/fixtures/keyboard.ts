import type { Page } from "@playwright/test";

/** 画面のキーボードの代わりに、ページの `visualViewport` の高さを height だけ低くする。 */
export const openKeyboard = (page: Page, height: number) =>
  page.evaluate((covered) => {
    const viewport = window.visualViewport;
    if (!viewport) throw new Error("visualViewport が無い");
    Object.defineProperty(viewport, "height", {
      configurable: true,
      get: () => window.innerHeight - covered,
    });
    viewport.dispatchEvent(new Event("resize"));
  }, height);

/** `openKeyboard` で低くした高さを戻す。 */
export const closeKeyboard = (page: Page) =>
  page.evaluate(() => {
    const viewport = window.visualViewport;
    if (!viewport) throw new Error("visualViewport が無い");
    Reflect.deleteProperty(viewport, "height");
    viewport.dispatchEvent(new Event("resize"));
  });
