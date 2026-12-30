import { expect, test } from "@playwright/test";

import { check, intro, step } from "@fukuemon/e2e/caption";
import { playgroundEmbedFrame } from "../../selectors/article-body";
import { stubPlayground } from "../../fixtures/stub-playground";
import { mainLandmark, pageHeadings } from "../../selectors/garden";

test.describe("記事の一覧", () => {
  test("1 本目の記事の題を押した場合、その記事のページが開き、見出しが出ること", async ({
    page,
  }) => {
    await page.goto("/articles");
    await intro(page, "記事の一覧から、1 本目の記事を開く");

    const firstLink = page.getByTestId(/^article-list-open-/).first();
    await step(page, "前提 記事の一覧に、記事のページへのリンクがある", async () => {
      await expect(page.getByTestId("article-list-heading")).toHaveText("記事");
      await expect(page.getByTestId("article-list-results")).toBeVisible();
      await expect(firstLink).toHaveAttribute("href", /^\/articles\/.+/);
    });
    await step(page, "もし 1 本目の記事の題を押す", async () => {
      await firstLink.click();
    });
    await check(page, "ならば 記事のページが開き、題の見出しが出る", async () => {
      await expect(page).toHaveURL(/\/articles\/.+/);
      await expect(page.getByTestId("article-detail-title")).toHaveText(/\S/);
      await expect(page.getByTestId("article-detail-dates")).toBeVisible();
      await expect(page.getByTestId("article-detail-body")).toBeVisible();
    });
  });

  test("記事の一覧は、main のランドマークと h1 を 1 つずつ持つこと", async ({ page }) => {
    await page.goto("/articles");
    await check(page, "ならば main のランドマークと h1 が 1 つずつある", async () => {
      await expect(mainLandmark(page)).toHaveCount(1);
      await expect(pageHeadings(page)).toHaveCount(1);
    });
  });

  test("記事の終わりのシリーズの名前からシリーズ詳細へ移り、記事詳細と記事一覧へ移動できること", async ({
    page,
  }) => {
    await page.goto("/articles/article-elements/playground-node/");
    const seriesLink = page.getByTestId("article-detail-series-link");
    await expect(seriesLink).toHaveAttribute("href", "/series/article-elements");
    await seriesLink.click();

    await expect(page).toHaveURL(/\/series\/.+/);
    await expect(page.getByTestId("series-detail-breadcrumb")).toBeVisible();
    await expect(page.getByTestId("series-detail-title")).toHaveText(/\S/);
    await expect(page.getByTestId("series-detail-description")).toHaveText(/\S/);
    await expect(page.getByTestId("series-detail-results")).toBeVisible();

    await page
      .getByTestId(/^series-detail-open-/)
      .first()
      .click();
    await expect(page).toHaveURL(/\/articles\/.+/);
    await expect(page.getByTestId("article-detail-title")).toHaveText(/\S/);

    await page.goBack();
    await page.getByTestId("series-detail-breadcrumb-articles").click();
    await expect(page).toHaveURL(/\/articles\/?$/);
  });

  test("実行環境の埋め込みとシリーズを持つ記事詳細で、見出し・本文・埋め込み起動ボタン・前後記事のリンクが表示されること", async ({
    page,
  }) => {
    await page.goto("/articles/article-elements/playground-node/");
    await expect(page.getByTestId("article-detail-title")).toHaveText(/\S/);
    await expect(page.getByTestId("article-detail-dates")).toBeVisible();
    await expect(page.getByTestId("article-detail-body")).toBeVisible();
    await expect(page.getByTestId("article-detail-embed-node-server")).toBeVisible();
    await expect(page.getByTestId("article-detail-playground-open-node-server")).toBeVisible();
    await expect(page.getByTestId("article-detail-series")).toBeVisible();
    await expect(page.getByTestId("article-detail-series-progress")).toBeVisible();
    await expect(page.getByTestId("article-detail-series-prev")).toHaveAttribute(
      "href",
      /^\/articles\/.+/,
    );
    await expect(page.getByTestId("article-detail-series-next")).toHaveAttribute(
      "href",
      /^\/articles\/.+/,
    );
  });

  test("実行環境の埋め込みを開いた場合、埋め込みの枠にブラウザの既定の枠線が出ないこと", async ({
    page,
  }) => {
    await stubPlayground(page);
    await page.goto("/articles/article-elements/playground-node/");
    await page.getByTestId("article-detail-playground-open-node-server").click();

    const frame = playgroundEmbedFrame(page);
    await expect(frame).toBeVisible();
    await expect(frame).toHaveCSS("border-top-width", "0px");
  });
});
