import type { Page } from "@playwright/test";

/** head の中の、書体を先に読み込む link */
export const fontPreloads = (page: Page) => page.locator('head link[rel="preload"][as="font"]');
