import type { Page } from "@playwright/test";

// limit: Playwright の Chromium と WebKit は、戻るでページを復元しない（pageshow の persisted が false になる）。復元を、persisted が true の pageshow を送って模す
export const restoreFromHistory = async (page: Page) => {
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
};
