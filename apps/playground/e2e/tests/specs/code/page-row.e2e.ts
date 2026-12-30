import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { fakeRuntimeBackend } from "../../fixtures/code-page";
import { recordDatabaseTiming } from "../../fixtures/database-timing";
import {
  bannerHeading,
  bannerRegion,
  editorContent,
  openMenu,
  siteListLink,
  siteLogoSign,
  siteNavigationLinks,
  sqlContent,
} from "../../selectors/code-page";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
});

for (const [name, url, ready] of [
  ["Node の教材", "/code/", editorContent],
  ["SQL だけの教材", "/code/?runtimes=sql", sqlContent],
] as const) {
  test(`${name}は、サイトのヘッダーを出さず、教材名の行をページのヘッダーにする`, async ({
    page,
  }) => {
    await fakeRuntimeBackend(page);
    await recordDatabaseTiming(page);
    await page.goto(url);
    await expect(ready(page)).toBeVisible();

    await expect(page.getByTestId("playground-header")).toHaveCount(0);
    await expect(bannerRegion(page).getByTestId("playground-code-menu")).toBeVisible();
    await expect(bannerHeading(page)).toHaveText("コードの実行環境");
    await expect(siteNavigationLinks(page)).toHaveCount(2);
    expect((await siteLogoSign(page).boundingBox())?.height).toBe(24);
    await expect(siteListLink(page)).toBeVisible();
  });
}

test("高さ 500px の「…」は全部の項目を選べ、閉じた状態と開いた状態に axe の違反が無い", async ({
  page,
}) => {
  await fakeRuntimeBackend(page);
  await page.setViewportSize({ width: 1280, height: 500 });
  await page.goto("/code/");
  await expect(editorContent(page)).toBeVisible();
  await expect(page.getByTestId("playground-code-save-status")).toContainText("保存済み");
  expect((await new AxeBuilder({ page }).analyze()).violations).toStrictEqual([]);

  await page.getByTestId("playground-code-menu").click();
  await expect(page.getByTestId("playground-code-theme-dark")).toBeInViewport({ ratio: 1 });
  // constraint: 開く途中の薄い色を axe が色の違反にしないように、現れる動きが終わるのを待つ
  await openMenu(page).evaluate((menu) =>
    Promise.all(menu.getAnimations().map((animation) => animation.finished)),
  );
  expect((await new AxeBuilder({ page }).analyze()).violations).toStrictEqual([]);
});

test("「…」で明るさを選ぶと、メニューを閉じてフォーカスを「…」へ戻す", async ({ page }) => {
  await fakeRuntimeBackend(page);
  await page.goto("/code/");
  const menu = page.getByTestId("playground-code-menu");
  await menu.click();
  await page.getByTestId("playground-code-theme-dark").click();

  await expect(openMenu(page)).toHaveCount(0);
  await expect(menu).toBeFocused();
});

test("「…」の「記事」は、同じタブで記事の一覧へ移る", async ({ page }) => {
  await fakeRuntimeBackend(page);
  await page.route("https://fukuemon.dev/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>記事</title>" }),
  );
  await page.goto("/code/");
  await page.getByTestId("playground-code-menu").click();
  await page.getByTestId("playground-code-menu-articles").click();

  await expect(page).toHaveURL("https://fukuemon.dev/articles");
});

test("教材が見つからないときは、サイトのヘッダーを出す", async ({ page }) => {
  await page.goto("/code/?project=missing");

  await expect(page.getByTestId("playground-code-not-found")).toBeVisible();
  await expect(page.getByTestId("playground-header")).toBeVisible();
});
