import type { Page } from "@playwright/test";

/** 組み立てが初めてメインスレッドを空けるところで止め、`releaseBuild` を呼ぶまで進ませない。開く前に呼ぶ */
export const holdBuild = (page: Page) =>
  page.addInitScript(() => {
    const original = scheduler.yield.bind(scheduler);
    const waiting: (() => void)[] = [];
    let released = false;
    scheduler.yield = () =>
      released
        ? original()
        : new Promise<void>((resolve) => {
            waiting.push(resolve);
          });
    window.__releaseBuild = () => {
      released = true;
      for (const resolve of waiting.splice(0)) resolve();
    };
  });

/** `holdBuild` で止めた組み立てを再開する */
export const releaseBuild = (page: Page) => page.evaluate(() => window.__releaseBuild?.());
