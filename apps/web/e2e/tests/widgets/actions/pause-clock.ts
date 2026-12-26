import type { Page } from "@playwright/test";

/** `page.clock.install` した後の時計を、少し先の時刻で止める */
export const pauseClock = async (page: Page) => {
  // constraint: pauseAt は指定の時刻を過ぎていると失敗するので、時刻を読んでから止めるまでの遅れの分を足す
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 500);
};
