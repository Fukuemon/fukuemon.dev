import type { Locator, Page } from "@playwright/test";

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

/** 項目のアイコン。読み上げに出さない絵なので、要素の名前で拾う */
export const bottomBarIcon = (link: Locator) => link.locator("svg");

/** 項目の文字。縮んだ形で隠すのはこの要素なので、要素の名前で拾う */
export const bottomBarLabel = (link: Locator) => link.locator("span");
