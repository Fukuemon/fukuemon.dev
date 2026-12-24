import { expect, test, type Locator, type Page } from "@playwright/test";

import {
  articlesNavLink,
  playgroundNavLink,
  siteHeader,
  siteHeaderBar,
  siteHeaderLogo,
} from "../../selectors/site-header";
import { presetSettings } from "../../widgets/actions/preset-settings";

const SCROLLABLE_ARTICLE = "/articles/article-elements/body-and-figure";

const hasTargetSize = async (locator: Locator) => {
  const box = await locator.boundingBox();
  return box !== null && box.width >= 44 && box.height >= 44;
};

const hasNoHorizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

const scrollToY = (page: Page, y: number) => page.evaluate((top) => window.scrollTo(0, top), y);

const headerTop = async (page: Page) => {
  const box = await siteHeader(page).boundingBox();
  return box?.y ?? null;
};

test.describe("サイトのヘッダー", () => {
  for (const viewport of [
    { width: 320, height: 640 },
    { width: 375, height: 812 },
    { width: 1280, height: 800 },
  ]) {
    test.describe(`幅 ${viewport.width}px`, () => {
      test.use({ viewport });

      test("畳まれず全リンクが 44px 以上で横スクロールが出ないこと", async ({ page }) => {
        await page.goto("/articles");
        await expect(siteHeaderLogo(page)).toBeVisible();
        await expect(articlesNavLink(page)).toBeVisible();
        await expect(playgroundNavLink(page)).toBeVisible();
        await expect(page.getByTestId("site-header-menu")).toHaveCount(0);
        await expect(articlesNavLink(page)).toHaveAttribute("aria-current", "page");

        for (const link of [siteHeaderLogo(page), articlesNavLink(page), playgroundNavLink(page)]) {
          await expect.poll(() => hasTargetSize(link)).toBe(true);
        }

        await expect
          .poll(async () => {
            const articles = await articlesNavLink(page).boundingBox();
            const playground = await playgroundNavLink(page).boundingBox();
            return (
              articles !== null &&
              playground !== null &&
              Math.abs(playground.y - articles.y) <= 1 &&
              playground.x > articles.x
            );
          })
          .toBe(true);
        await expect.poll(() => hasNoHorizontalOverflow(page)).toBe(true);
      });
    });
  }

  test.describe("幅 1280px でのスクロールと帯表示", () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test("40px 超のスクロールで 1 枚のガラス帯と下端 1px 罫線が出て、上端に固定されること", async ({
      page,
    }) => {
      await page.goto(SCROLLABLE_ARTICLE);
      await expect(siteHeaderBar(page)).toHaveCSS("opacity", "0");
      await expect(siteHeaderBar(page)).toHaveCSS("border-bottom-width", "1px");
      await expect(siteHeaderBar(page)).toHaveCSS("backdrop-filter", "blur(8px)");

      await scrollToY(page, 200);
      await expect(siteHeader(page)).toHaveAttribute("data-scrolled", "true");
      await expect(siteHeaderBar(page)).toHaveCSS("opacity", "1");
      await expect.poll(() => headerTop(page)).toBe(0);

      await scrollToY(page, 20);
      await expect(siteHeader(page)).not.toHaveAttribute("data-scrolled", "true");
      await expect(siteHeaderBar(page)).toHaveCSS("opacity", "0");
    });
  });

  test.describe("幅 375px でのスクロール隠しと復帰", () => {
    test.use({ viewport: { width: 375, height: 812 } });

    test("下スクロールで隠れ、上スクロールおよび 40px 未満への復帰で再表示されること", async ({
      page,
    }) => {
      await page.goto(SCROLLABLE_ARTICLE);
      await expect.poll(() => headerTop(page)).toBe(0);

      await scrollToY(page, 240);
      await expect(siteHeader(page)).toHaveAttribute("data-scrolled", "true");
      await expect(siteHeader(page)).toHaveAttribute("data-hidden", "true");
      await expect.poll(async () => (await headerTop(page)) ?? 0).toBeLessThan(0);

      await scrollToY(page, 160);
      await expect(siteHeader(page)).not.toHaveAttribute("data-hidden", "true");
      await expect.poll(() => headerTop(page)).toBe(0);

      await scrollToY(page, 280);
      await expect(siteHeader(page)).toHaveAttribute("data-hidden", "true");
      await scrollToY(page, 20);
      await expect(siteHeader(page)).not.toHaveAttribute("data-hidden", "true");
      await expect.poll(() => headerTop(page)).toBe(0);
    });

    test("隠れた状態でキーボードフォーカスが入ると即座に戻り、フォーカス中は下スクロールでも隠れないこと", async ({
      page,
    }) => {
      await page.goto(SCROLLABLE_ARTICLE);
      await scrollToY(page, 260);
      await expect(siteHeader(page)).toHaveAttribute("data-hidden", "true");
      await expect.poll(async () => (await headerTop(page)) ?? 0).toBeLessThan(0);

      await page.keyboard.press("Tab");
      await expect(siteHeaderLogo(page)).toBeFocused();
      await expect(siteHeader(page)).not.toHaveAttribute("data-hidden", "true");
      await expect.poll(() => headerTop(page)).toBe(0);

      await scrollToY(page, 420);
      await expect(siteHeader(page)).not.toHaveAttribute("data-hidden", "true");
      await expect.poll(() => headerTop(page)).toBe(0);
    });

    test("表示の設定でアニメーションをオフにした場合、スマホ幅でも隠れず固定されること", async ({
      page,
    }) => {
      await presetSettings(page, { motion: "off" });
      await page.goto(SCROLLABLE_ARTICLE);
      await scrollToY(page, 260);
      await expect(siteHeader(page)).toHaveAttribute("data-scrolled", "true");
      await expect(siteHeader(page)).not.toHaveAttribute("data-hidden", "true");
      await expect.poll(() => headerTop(page)).toBe(0);
    });
  });

  test.describe("幅 375px で OS の動きを減らす設定", () => {
    test.use({ viewport: { width: 375, height: 812 }, reducedMotion: "reduce" });

    test("下スクロールしてもスマホ幅でヘッダーが隠れないこと", async ({ page }) => {
      await page.goto(SCROLLABLE_ARTICLE);
      await scrollToY(page, 260);
      await expect(siteHeader(page)).toHaveAttribute("data-scrolled", "true");
      await expect(siteHeader(page)).not.toHaveAttribute("data-hidden", "true");
      await expect.poll(() => headerTop(page)).toBe(0);
    });
  });

  test.describe("幅 375px で JavaScript を無効にしたとき", () => {
    test.use({ viewport: { width: 375, height: 812 }, javaScriptEnabled: false });

    test("帯と 1px 罫線が常時表示され、記事とプレイグラウンドへ遷移できること", async ({
      page,
    }) => {
      await page.goto("/playground");
      await expect(siteHeaderBar(page)).toHaveCSS("opacity", "1");
      await expect(siteHeaderBar(page)).toHaveCSS("border-bottom-width", "1px");
      await articlesNavLink(page).click();
      await expect(page).toHaveURL(/\/articles\/?$/);
      await playgroundNavLink(page).click();
      await expect(page).toHaveURL(/\/playground\/?$/);
    });
  });
});
