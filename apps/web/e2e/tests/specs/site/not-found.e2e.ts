import { expect, test } from "@playwright/test";

test.describe("404 画面", () => {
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
