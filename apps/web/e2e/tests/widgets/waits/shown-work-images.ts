import type { Page } from "@playwright/test";

import { workItems } from "../../selectors/garden";
import { itemImages } from "../../selectors/works";

/** 作品の画像を全て画面に入れて、表示している画像の読み込みを待つ */
export const loadShownImages = async (page: Page) => {
  for (const index of (await workItems(page).all()).keys()) {
    for (const image of await itemImages(page, index).all()) {
      await image.scrollIntoViewIfNeeded();
      await image.evaluate((el) => (el instanceof HTMLImageElement ? el.decode() : undefined));
    }
  }
};
