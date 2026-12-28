import type { Page } from "@playwright/test";

/** ページの `body`。 */
export const pageBody = (page: Page) => page.locator("body");

/** 記事の 1 つ目のコードブロック。 */
export const firstCodeBlock = (page: Page) => page.locator(".expressive-code pre").first();

/** 一覧のページの、背景の墨の絵を薄くする層。 */
export const inkVeil = (page: Page) => page.locator(".ink-veil");
