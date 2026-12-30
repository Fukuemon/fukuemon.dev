import type { Page } from "@playwright/test";

/** 縦の位置へ、動きを付けずに移る */
export const scrollToY = (page: Page, y: number) =>
  page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
