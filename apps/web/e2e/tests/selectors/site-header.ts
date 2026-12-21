import type { Page } from "@playwright/test";

/** ヘッダーの「記事」のリンク。デスクトップのナビとモバイルのメニューで共通に扱い、リンクの役割と表示名も確認するため名前で拾う */
export const articlesNavLink = (page: Page) =>
  page.getByTestId("site-header").getByRole("link", { name: "記事", exact: true });

/** ヘッダーの「プレイグラウンド」。デスクトップのナビとモバイルのメニューで共通に扱い、リンクの役割と表示名も確認するため名前で拾う */
export const playgroundNavLink = (page: Page) =>
  page.getByTestId("site-header").getByRole("link", { name: "プレイグラウンド", exact: true });
