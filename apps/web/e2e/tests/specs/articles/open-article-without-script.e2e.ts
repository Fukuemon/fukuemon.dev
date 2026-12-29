import { expect, test } from "@playwright/test";

import { codeFrame, scriptNotice } from "../../selectors/article-body";

// constraint: test.use の javaScriptEnabled: false は HTML の読み方を変えず noscript の中身が要素にならないので、ブラウザの設定で止める
test.use({ launchOptions: { args: ["--blink-settings=scriptEnabled=false"] } });

test.describe("JavaScript が動かない記事", () => {
  test("開いた場合、コードと案内が出て、開くボタンと下のバーが出ないこと", async ({ page }) => {
    await page.goto("/articles/article-elements/playground-node/");
    await expect(codeFrame(page, "node:http").first()).toBeVisible();
    await expect(scriptNotice(page)).toBeVisible();
    await expect(scriptNotice(page)).toHaveText(
      "コードを書き換えて動かすには、JavaScript が必要です。",
    );
    await expect(page.getByTestId("article-detail-playground-open-node-server")).toBeHidden();
    await expect(page.getByTestId("article-detail-bar-pane-editor")).toBeHidden();
  });
});
