import { expect, test } from "@playwright/test";

import { check, intro, step } from "@fukuemon/e2e/caption";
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

  test("シリーズ詳細から記事詳細と記事一覧へ移動できること", async ({ page }) => {
    await page.goto("/articles");
    const firstSeries = page.getByTestId(/^article-list-series-/).first();
    await expect(firstSeries).toHaveAttribute("href", /^\/series\/.+/);
    await firstSeries.click();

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

  test("実行環境の埋め込みを持つ記事詳細に統一後の data-testid が描画されること", async ({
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

  test("存在しないパスで 404 画面が表示され、記事一覧へのリンクから遷移できること", async ({
    page,
  }) => {
    const response = await page.goto("/not-found-check-path");
    expect(response?.status()).toBe(404);
    await expect(page.getByTestId("not-found-heading")).toHaveText("ページが見つかりません");
    await expect(page.getByTestId("not-found-message")).toHaveText(
      "お探しのページは、移動したか削除されました。",
    );
    await expect(page.getByTestId("not-found-top")).toHaveAttribute("href", "/");
    await page.getByTestId("not-found-articles").click();
    await expect(page).toHaveURL(/\/articles\/?$/);
  });
});
