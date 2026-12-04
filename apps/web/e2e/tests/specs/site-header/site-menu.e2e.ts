import { expect, test, type Page } from "@playwright/test";

import { mainLandmark } from "../../selectors/garden";
import { articlesNavLink, playgroundNavLink } from "../../selectors/site-header";

const menuButton = (page: Page) => page.getByTestId("site-menu-button");

// limit: Playwright の Chromium と WebKit は、戻るでページを復元しない（pageshow の persisted が false になる）。復元を、persisted が true の pageshow を送って模す
const restoreFromHistory = async (page: Page) => {
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
};

test.describe("サイトのヘッダー", () => {
  test.describe("幅 390px", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("ページを開いた場合、メニューのボタンが 44px 四方以上で出て、リンクは出ないこと", async ({
      page,
    }) => {
      await page.goto("/articles");
      await expect(menuButton(page)).toBeVisible();
      await expect
        .poll(async () => {
          const box = await menuButton(page).boundingBox();
          return box !== null && box.width >= 44 && box.height >= 44;
        })
        .toBe(true);
      await expect(articlesNavLink(page)).toBeHidden();
      await expect(playgroundNavLink(page)).toBeHidden();
    });

    test("メニューを開いて「プレイグラウンド」を押した場合、/playground に移ること", async ({
      page,
    }) => {
      await page.goto("/articles");
      await menuButton(page).click();
      await expect(articlesNavLink(page)).toBeVisible();
      await playgroundNavLink(page).click();
      await expect(page).toHaveURL(/\/playground\/?$/);
    });

    test("キーボードで開いたメニューのリンクで Esc を押した場合、メニューが閉じ、ボタンにフォーカスが戻ること", async ({
      page,
    }) => {
      await page.goto("/articles");
      await menuButton(page).focus();
      await page.keyboard.press("Enter");
      await expect(playgroundNavLink(page)).toBeVisible();
      await page.keyboard.press("Tab");
      await expect(articlesNavLink(page)).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(playgroundNavLink(page)).toBeHidden();
      await expect(menuButton(page)).toBeFocused();
    });

    test("メニューが開いたままブラウザがページを復元した場合、メニューが閉じること", async ({
      page,
    }) => {
      await page.goto("/articles");
      await menuButton(page).click();
      await expect(playgroundNavLink(page)).toBeVisible();
      await restoreFromHistory(page);
      await expect(playgroundNavLink(page)).toBeHidden();
    });

    test("メニューが開いているときにメニューの外を押した場合、メニューが閉じること", async ({
      page,
    }) => {
      await page.goto("/articles");
      await menuButton(page).click();
      await expect(playgroundNavLink(page)).toBeVisible();
      await mainLandmark(page).click({ position: { x: 10, y: 10 } });
      await expect(playgroundNavLink(page)).toBeHidden();
    });
  });

  test.describe("幅 390px で JavaScript を無効にしたとき", () => {
    test.use({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });

    test("メニューを開いて「記事」を押した場合、/articles に移ること", async ({ page }) => {
      await page.goto("/playground");
      await menuButton(page).click();
      await articlesNavLink(page).click();
      await expect(page).toHaveURL(/\/articles\/?$/);
    });
  });

  test.describe("幅 1280px", () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test("ページを開いた場合、メニューのボタンが出ず、リンクが横に並ぶこと", async ({ page }) => {
      await page.goto("/articles");
      await expect(menuButton(page)).toBeHidden();
      await expect(articlesNavLink(page)).toBeVisible();
      await expect(playgroundNavLink(page)).toBeVisible();
      await expect
        .poll(async () => {
          const articles = await articlesNavLink(page).boundingBox();
          const playground = await playgroundNavLink(page).boundingBox();
          return (
            articles !== null &&
            playground !== null &&
            playground.y === articles.y &&
            playground.x > articles.x
          );
        })
        .toBe(true);
    });
  });
});
