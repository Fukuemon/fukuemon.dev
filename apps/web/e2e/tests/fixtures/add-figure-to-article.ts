import type { Page } from "@playwright/test";

const BODY_START = /data-testid="article-detail-body"[^>]*>/;
const IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='80'/%3E";

/** 「コード」のボタンがある記事には図が無いので、配信する HTML の本文の先頭に画像を 1 枚足す。 */
export async function addFigureToArticle(page: Page, path: string) {
  await page.route(`**${path}`, async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    const body = html.replace(
      BODY_START,
      (start) => `${start}<p><img src="${IMAGE}" alt="足した画像"></p>`,
    );
    await route.fulfill({ response, body });
  });
}
