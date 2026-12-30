import type { Page } from "@playwright/test";

/** 画面の下に固定するバー。 */
export const bottomBar = (page: Page) => page.getByTestId("bottom-bar");

/** 下のバーの「記事」のリンク。リンクの役割と表示名も確認するため名前で拾う。 */
export const bottomArticlesLink = (page: Page) =>
  bottomBar(page).getByRole("link", { name: "記事", exact: true });

/** 下のバーの「プレイグラウンド」のリンク。リンクの役割と表示名も確認するため名前で拾う。 */
export const bottomPlaygroundLink = (page: Page) =>
  bottomBar(page).getByRole("link", { name: "プレイグラウンド", exact: true });

/** 下のバーの 2 つのリンク。 */
export const bottomBarLinks = (page: Page) => bottomBar(page).getByRole("link");

/** 本文の最後のリンク。行は全体がリンクなので、一覧では最後の行にあたる。本文のリンクは testid を持たないものがある。 */
export const lastMainLink = (page: Page) => page.getByRole("main").getByRole("link").last();

/** 本文の最後の li。行の下にタグがある画面では、リンクより下まで測る。 */
export const lastMainListItem = (page: Page) => page.getByRole("main").getByRole("listitem").last();

/** シリーズのページの見出し。 */
export const seriesTitle = (page: Page) => page.getByTestId("series-detail-title");

/** 404 の画面の見出し。 */
export const notFoundHeading = (page: Page) => page.getByTestId("not-found-heading");

/** 下のバーの「表示」のボタン。 */
export const viewButton = (page: Page) => page.getByTestId("bottom-bar-view");

/** 読み上げの対象になっている「表示」のボタン。対象にならないことを確かめるために役割と名前で拾う。 */
export const viewButtonByName = (page: Page) =>
  bottomBar(page).getByRole("button", { name: "表示", exact: true });

/** 「表示」の面。 */
export const viewSheet = (page: Page) => page.getByTestId("view-sheet");

/** 面の上端の、指で引き下げる範囲。 */
export const viewSheetHandle = (page: Page) => page.getByTestId("view-sheet-handle");

/** 面の「閉じる」のボタン。 */
export const viewSheetClose = (page: Page) =>
  viewSheet(page).getByRole("button", { name: "閉じる", exact: true });

/** 面の明るさのボタン。 */
export const viewSheetTheme = (page: Page, value: "auto" | "light" | "dark") =>
  page.getByTestId(`view-sheet-theme-${value}`);

/** 面のアニメーションのスイッチ。 */
export const viewSheetMotion = (page: Page) =>
  viewSheet(page).getByRole("switch", { name: "アニメーション" });

/** 面の中の全ての操作。 */
export const viewSheetOperations = (page: Page) => viewSheet(page).getByRole("button");
