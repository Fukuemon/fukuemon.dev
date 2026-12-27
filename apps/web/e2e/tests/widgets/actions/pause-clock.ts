import type { Page } from "@playwright/test";

/** `page.clock.install` した後の時計を、少し先の時刻で止める */
export const pauseClock = async (page: Page) => {
  // constraint: pauseAt は指定の時刻を過ぎていると失敗するので、時刻を読んでから止めるまでの遅れの分を足す
  const pause = async () => page.clock.pauseAt((await page.evaluate(() => Date.now())) + 500);

  await pause().catch(async (error: unknown) => {
    if (!(error instanceof Error && error.message.includes("Cannot fast-forward to the past"))) {
      throw error;
    }
    // constraint: 過去の時刻で失敗した pauseAt も時計は止めるので、読み直した時刻は過ぎない。止め直しは 1 回でよい
    await pause();
  });
};
