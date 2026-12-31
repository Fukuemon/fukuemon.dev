import type { Page } from "@playwright/test";

/** 縦の位置を順に移る。1 回ごとに 2 コマ待ち、scroll イベントを 1 回ずつ受けさせる */
export const scrollThrough = async (page: Page, ...ys: number[]) => {
  for (const y of ys) {
    await page.evaluate(
      (top) =>
        new Promise<void>((resolve) => {
          window.scrollTo({ top, behavior: "instant" });
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
      y,
    );
  }
};
