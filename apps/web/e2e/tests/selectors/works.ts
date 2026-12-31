import type { Page } from "@playwright/test";

/** 作品の項目。`index` は一覧の 0 始まりの位置 */
export const workItem = (page: Page, index: number) => page.getByTestId(`top-garden-work-${index}`);

/** 作品の画像。隠した側を数えないことを確かめるので、役割で拾う */
export const itemImages = (page: Page, index: number) => workItem(page, index).getByRole("img");

/** 作品の説明の段落 */
export const workDescription = (page: Page, index: number) =>
  workItem(page, index).locator("p").first();

/** 「大きく見る」のボタン。読み上げの名前に作品の題が入ることを確かめるので、役割で拾う */
export const zoomButton = (page: Page) =>
  page.getByRole("button", { name: "depwalk の画像を大きく見る" });

/** 拡大の面。読み上げの名前が作品の題になることを確かめるので、役割で拾う */
export const zoomDialog = (page: Page) => page.getByRole("dialog", { name: "depwalk" });

/** 拡大の面の中の画像。隠した側を数えないことを確かめるので、役割で拾う */
export const zoomImages = (page: Page) => zoomDialog(page).getByRole("img");

/** 拡大の面の中で、フォーカスを持つ要素 */
export const zoomFocused = (page: Page) => zoomDialog(page).locator(":focus");

/** 拡大の面の見出し */
export const zoomTitle = (page: Page) => zoomDialog(page).getByRole("heading", { name: "depwalk" });

/** 拡大の面の閉じるボタン */
export const zoomClose = (page: Page) => zoomDialog(page).getByRole("button", { name: "閉じる" });

/** 拡大の面の中の、横に送れる画像の領域 */
export const zoomScroller = (page: Page) =>
  zoomDialog(page).getByRole("group", { name: "depwalk の画像" });

/** 埋め込んだ図の枠線。SVG の中の要素は testid を持たないので属性で拾う */
export const diagramRect = (page: Page) =>
  workItem(page, 3).locator('svg rect[stroke^="var("]').first();
