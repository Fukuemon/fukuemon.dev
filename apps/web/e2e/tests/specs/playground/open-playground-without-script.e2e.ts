import { expect, test } from "@playwright/test";

// constraint: test.use の javaScriptEnabled: false は HTML の読み方を変えず noscript の中身が要素にならないので、ブラウザの設定で止める
test.use({ launchOptions: { args: ["--blink-settings=scriptEnabled=false"] } });

test.describe("JavaScript が動かないプレイグラウンドの一覧", () => {
  test("開いた場合、JavaScript が必要という案内を出すこと", async ({ page }) => {
    await page.goto("/playground");
    await expect(page.getByTestId("playground-list-lead")).toBeVisible();
    await expect(page.getByTestId(/^playground-list-sample-/)).toHaveCount(5);
    await expect(page.getByTestId(/^playground-list-sample-/).first()).toBeVisible();
    const notice = page.getByTestId("playground-list-noscript");
    await expect(notice).toBeVisible();
    await expect(notice).toHaveText("コードを書き換えて動かすには、JavaScript が必要です。");
  });
});
