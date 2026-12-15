import type { Locator, Page } from "@playwright/test";

// constraint: Zensical が Markdown とナビから作る DOM には testid を付けられないので、class と構造で指す。受け入れの spec を消した後に、別の pull request でこのファイルを消す(context/testing/evidence.md)

const exactText = (text: string) =>
  new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`);

/** 上部のタブのうち、名前が name の項目 */
export const navTab = (page: Page, name: string): Locator =>
  page.locator(".md-tabs__item").filter({ hasText: exactText(name) });

/** 左のサイドバー */
export const sidebar = (page: Page): Locator => page.locator(".md-sidebar--primary");

/** within の中の、名前が name の折りたたみの節 */
export const sidebarSection = (within: Locator, name: string): Locator =>
  within.locator("li.md-nav__item--nested").filter({
    has: within
      .page()
      .locator(":scope > label.md-nav__link")
      .filter({ hasText: exactText(name) }),
  });

/** 節を開閉するラベル */
export const sectionToggle = (section: Locator): Locator =>
  section.locator(":scope > label.md-nav__link");

/** 節の直下に並ぶページのリンク */
export const sectionPages = (section: Locator): Locator =>
  section.locator(":scope > nav > ul > li > a.md-nav__link");

/** サイドバーの、href に text を含むリンク */
export const sidebarLinksTo = (page: Page, text: string): Locator =>
  sidebar(page).locator(`a[href*="${text}"]`);

/** 画面仕様書の 3 ペインビューアーへのリンク */
export const viewerLink = (page: Page): Locator =>
  sidebar(page).locator('a[href="/screens/index.html"]');

/** 画面仕様書の「画面」の区画の、状態のタブの組 */
const snapshotSection = (page: Page): Locator => page.locator('h2[id="画面"] + .tabbed-set');

/** 「画面」の区画の状態のタブのラベル */
export const stateTabs = (page: Page): Locator =>
  snapshotSection(page).locator(":scope > .tabbed-labels > label");

/** 「画面」の区画の、index 番目の状態の中身 */
export const stateBlock = (page: Page, index: number): Locator =>
  snapshotSection(page).locator(":scope > .tabbed-content > .tabbed-block").nth(index);

/** 状態の中身の、幅（desktop、mobile）のタブのラベル */
export const widthTabs = (block: Locator): Locator =>
  block.locator(".tabbed-set > .tabbed-labels > label");

/** 状態の中身の画像 */
export const snapshotImages = (block: Locator): Locator => block.locator("img");

/** 状態の中身の「未撮影」の文 */
export const notCaptured = (block: Locator): Locator =>
  block.locator(":scope > p").filter({ hasText: exactText("未撮影") });
