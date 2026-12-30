import type { Page } from "@playwright/test";

/** サイト共通ヘッダー。 */
export const siteHeader = (page: Page) => page.getByTestId("site-header");

/** スクロール時に出る透過ガラスの帯と下端 1px 罫線。 */
export const siteHeaderBar = (page: Page) => page.getByTestId("site-header-bar");

/** ヘッダーのロゴのリンク。 */
export const siteHeaderLogo = (page: Page) => page.getByTestId("site-header-logo");

/** ロゴの署名の絵。ビルドのときに作る SVG で、testid を付けられない */
export const siteHeaderLogoSign = (page: Page) => siteHeaderLogo(page).locator("svg");

/** ヘッダーの「記事」のリンク。リンクの役割と表示名も確認するため名前で拾う。 */
export const articlesNavLink = (page: Page) =>
  siteHeader(page).getByRole("link", { name: "記事", exact: true });

/** ヘッダーの「プレイグラウンド」のリンク。リンクの役割と表示名も確認するため名前で拾う。 */
export const playgroundNavLink = (page: Page) =>
  siteHeader(page).getByRole("link", { name: "プレイグラウンド", exact: true });

/** ヘッダーの、ライトとダークを選ぶボタン。 */
export const siteHeaderThemeButton = (page: Page) => page.getByTestId("site-header-theme");

/** island が動き出した後の、ライトとダークを選ぶボタン。動き出す前に押すと、メニューが開かない。 */
export const siteHeaderThemeReady = (page: Page) =>
  page.locator("astro-island:not([ssr]) [data-testid=site-header-theme]");

/** 読み上げの対象になっている、ライトとダークを選ぶボタン。対象にならないことを確かめるために名前で拾う。 */
export const siteHeaderThemeByName = (page: Page) =>
  siteHeader(page).getByRole("button", { name: /^明るさ/ });

/** ヘッダーの 2 つのリンクを並べる枠。 */
export const siteHeaderNavList = (page: Page) => siteHeader(page).getByRole("list");

/** ライトとダークを選ぶメニュー。面と影を読むために役割で拾う。 */
export const siteHeaderThemeMenu = (page: Page) => siteHeader(page).getByRole("menu");

/** 庭の上で帯が出る前に、明るさのボタンの後ろに敷くガラスの面 */
export const siteHeaderThemeSurface = (page: Page) => page.getByTestId("site-header-theme-surface");

/** ヘッダーの全ての操作（ロゴ、移動のリンク、ボタン）。 */
export const siteHeaderOperations = (page: Page) => siteHeader(page).locator("a, button");

/** 明るさのメニューの項目。 */
export const siteHeaderThemeItem = (page: Page, value: string) =>
  page.getByTestId(`site-header-theme-${value}`);

/** ヘッダーの中の移動の領域。読み上げの対象に残らないことを確かめるために役割で拾う。 */
export const siteHeaderLandmarks = (page: Page) => siteHeader(page).getByRole("navigation");
