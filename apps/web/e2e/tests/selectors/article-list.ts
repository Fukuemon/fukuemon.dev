import type { Locator, Page } from "@playwright/test";

/** 一覧の行のリンクの中の題名。 */
export const listRowTitle = (link: Locator): Locator => link.locator("span > span").first();

/** シリーズの位置表示の中の、見える「何本目 / 本数」の文字。 */
export const seriesPosition = (page: Page, text: string): Locator =>
  page.getByTestId("article-detail-series-progress").getByText(text, { exact: true });
