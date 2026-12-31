import { expect, test } from "@playwright/test";

import { articlePageBody, codeFrame, codeOpen, scriptNotice } from "../../selectors/article-body";

// constraint: test.use の javaScriptEnabled: false は HTML の読み方を変えず noscript の中身が要素にならないので、ブラウザの設定で止める
// constraint: 幅 48rem 以上は下のバーと「コード」を出さないので、出る幅で確認する
test.use({
  launchOptions: { args: ["--blink-settings=scriptEnabled=false"] },
  viewport: { width: 390, height: 844 },
});

test.describe("JavaScript が動かない記事", () => {
  test("開いた場合、コードと案内が出て、開くボタン、「コード」のボタン、下のバーが出ないこと", async ({
    page,
  }) => {
    await page.goto("/articles/article-elements/playground-node/");
    await expect(codeFrame(page, "node:http").first()).toBeVisible();
    await expect(scriptNotice(page)).toBeVisible();
    await expect(scriptNotice(page)).toHaveText(
      "コードを書き換えて動かすには、JavaScript が必要です。",
    );
    await expect(page.getByTestId("article-detail-playground-open-node-server")).toBeHidden();
    await expect(codeOpen(page)).toBeHidden();
    await expect(page.getByTestId("article-detail-bar-pane-editor")).toBeHidden();
  });

  test("開いた場合、面とバーのための余白を末尾に取らないこと", async ({ page }) => {
    await page.goto("/articles/article-elements/playground-node/");
    await expect(articlePageBody(page)).toHaveCSS("padding-bottom", "0px");
  });

  test("記事の一覧を読んで記事を開き、記事の終わりからシリーズのページへ移れること", async ({
    page,
  }) => {
    await page.goto("/articles");
    await page.getByTestId("article-list-open-article-elements-playground-node").click();
    await expect(page).toHaveURL(/\/articles\/article-elements\/playground-node\/?$/);
    await expect(page.getByTestId("article-detail-title")).toHaveText(/\S/);
    await page.getByTestId("article-detail-series-link").click();
    await expect(page).toHaveURL(/\/series\/article-elements\/?$/);
    await expect(page.getByTestId("series-detail-title")).toHaveText(/\S/);
  });
});
