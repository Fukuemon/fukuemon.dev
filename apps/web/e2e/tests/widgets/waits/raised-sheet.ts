import type { Locator } from "@playwright/test";

/**
 * 下から引き上がる面が、下端を画面の下端にそろえて止まっているかを返す。
 * 開く transition が始まる前の面は下端が画面の下にあるので、false になる。
 */
export const isRaisedAndStill = (sheet: Locator) =>
  sheet.evaluate(
    (node) =>
      node.getAnimations().length === 0 &&
      Math.abs(node.getBoundingClientRect().bottom - innerHeight) < 1,
  );
