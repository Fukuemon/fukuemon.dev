import { expect, test, type Locator, type Page } from "@playwright/test";

import { articleHeading, articleLink, codeFrame, copyButton } from "../../selectors/article-body";
import { htmlElement } from "../../selectors/garden";
import {
  articlesNavLink,
  playgroundNavLink,
  siteHeader,
  siteHeaderBar,
  siteHeaderLogo,
  siteHeaderThemeButton,
  siteHeaderThemeReady,
} from "../../selectors/site-header";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { seenBefore } from "../../widgets/actions/seen-before";

const SCROLLABLE_ARTICLE = "/articles/article-elements/body-and-figure";

const hasTargetSize = async (locator: Locator) => {
  const box = await locator.boundingBox();
  return box !== null && box.width >= 44 && box.height >= 44;
};

const hasNoHorizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

const scrollToY = (page: Page, y: number) => page.evaluate((top) => window.scrollTo(0, top), y);

const currentScrollY = (page: Page) => page.evaluate(() => window.scrollY);

const headerBox = (page: Page) => siteHeader(page).boundingBox();

const headerTop = async (page: Page) => {
  const box = await headerBox(page);
  return box?.y ?? null;
};

const headerBottom = async (page: Page) => {
  const box = await headerBox(page);
  return box !== null ? box.y + box.height : null;
};

test.describe("サイトのヘッダー", () => {
  for (const { path, current, ...viewport } of [
    { width: 320, height: 640, path: SCROLLABLE_ARTICLE, current: "true" },
    { width: 375, height: 812, path: SCROLLABLE_ARTICLE, current: "true" },
    { width: 1280, height: 800, path: "/articles", current: "page" },
  ]) {
    test.describe(`幅 ${viewport.width}px`, () => {
      test.use({ viewport });

      test(`幅 ${viewport.width}px の場合、畳まれず 16px で全リンク 44px 以上かつ横スクロールが出ないこと`, async ({
        page,
      }) => {
        await page.goto(path);
        await expect(siteHeaderLogo(page)).toBeVisible();
        await expect(articlesNavLink(page)).toBeVisible();
        await expect(playgroundNavLink(page)).toBeVisible();
        await expect(page.getByTestId("site-header-menu")).toHaveCount(0);
        await expect(articlesNavLink(page)).toHaveAttribute("aria-current", current);
        await expect(articlesNavLink(page)).toHaveCSS("font-size", "16px");
        await expect(playgroundNavLink(page)).toHaveCSS("font-size", "16px");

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
              playground.y === articles.y &&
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

    test("幅 1280px で 40px 超スクロールした場合、1 枚のガラス帯と下端 1px 罫線が出て上端に固定されること", async ({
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

    test("幅 1280px でハッシュ付き URL を開いた場合、見出しが固定ヘッダーの下に表示されること", async ({
      page,
    }) => {
      await page.goto(`${SCROLLABLE_ARTICLE}#表`);
      const heading = articleHeading(page, "表");
      await expect(heading).toBeVisible();
      await expect.poll(() => heading.evaluate((el) => el.matches(":target"))).toBe(true);
      await expect(siteHeader(page)).toHaveAttribute("data-scrolled", "true");
      await expect(siteHeaderBar(page)).toHaveCSS("opacity", "1");

      await expect
        .poll(async () => {
          const headingRect = await heading.boundingBox();
          const bottom = await headerBottom(page);
          const viewportHeight = page.viewportSize()?.height ?? 0;
          return (
            headingRect !== null &&
            bottom !== null &&
            headingRect.y >= bottom &&
            headingRect.y < viewportHeight
          );
        })
        .toBe(true);
    });

    test("幅 1280px で途中までスクロールして Tab と Shift+Tab でヘッダーへ移動した場合、本文のスクロール位置が変わらないこと", async ({
      page,
    }) => {
      await page.goto(SCROLLABLE_ARTICLE);
      // constraint: 明るさのボタンは、動き出すまで Tab の順に入らない
      await expect(siteHeaderThemeButton(page)).toBeVisible();
      await scrollToY(page, 700);
      const scrolledY = await currentScrollY(page);
      expect(scrolledY).toBe(700);

      for (const target of [
        siteHeaderLogo(page),
        articlesNavLink(page),
        playgroundNavLink(page),
        siteHeaderThemeButton(page),
      ]) {
        await page.keyboard.press("Tab");
        await expect(target).toBeFocused();
        expect(await currentScrollY(page)).toBe(scrolledY);
      }

      const firstBodyLink = articleLink(page, "シリーズの前後のリンク");
      await scrollToY(page, 0);
      await firstBodyLink.focus();
      await expect(firstBodyLink).toBeFocused();
      await scrollToY(page, 700);
      const reverseStartY = await currentScrollY(page);
      expect(reverseStartY).toBe(700);

      for (const target of [
        siteHeaderThemeButton(page),
        playgroundNavLink(page),
        articlesNavLink(page),
        siteHeaderLogo(page),
      ]) {
        await page.keyboard.press("Shift+Tab");
        await expect(target).toBeFocused();
        expect(await currentScrollY(page)).toBe(reverseStartY);
      }
    });

    test("幅 1280px で本文内から Shift+Tab で戻った場合、フォーカス中の要素が固定ヘッダーに隠れないこと", async ({
      page,
    }) => {
      await page.goto(`${SCROLLABLE_ARTICLE}#表`);
      const peleLink = articleLink(page, "Pele");
      const firstCopyButton = copyButton(codeFrame(page, "article-pages.ts"));
      await expect(firstCopyButton).toBeVisible();
      await firstCopyButton.focus();

      let reachedPele = false;
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press("Shift+Tab");
        const isPele = await peleLink.evaluate((el) => document.activeElement === el);
        if (isPele) {
          reachedPele = true;
          break;
        }
      }
      expect(reachedPele).toBe(true);

      const linkRect = await peleLink.boundingBox();
      const bottom = await headerBottom(page);
      expect(linkRect !== null && bottom !== null && linkRect.y >= bottom).toBe(true);
    });

    test("トップの庭を表示していてスクロールしていない場合、ヘッダーの帯が出ないこと", async ({
      page,
    }) => {
      await seenBefore(page);
      await presetSettings(page, { season: "summer", time: "day" });
      await page.goto("/", { waitUntil: "domcontentloaded" });
      await expect(htmlElement(page)).toHaveClass(/\bstage-on\b/);
      await expect(siteHeaderBar(page)).toHaveCSS("opacity", "0");
    });
  });

  test.describe("幅境界 767px と 768px でのスクロール挙動", () => {
    test.describe("幅 767px", () => {
      test.use({ viewport: { width: 767, height: 800 } });

      test("幅 767px で下スクロールした場合、ヘッダーが隠れること", async ({ page }) => {
        await page.goto(SCROLLABLE_ARTICLE);
        await scrollToY(page, 240);
        await expect(siteHeader(page)).toHaveAttribute("data-hidden", "true");
        await expect.poll(async () => (await headerTop(page)) ?? 0).toBeLessThan(0);
      });
    });

    test.describe("幅 768px", () => {
      test.use({ viewport: { width: 768, height: 800 } });

      test("幅 768px で下スクロールした場合、ヘッダーが隠れず上端に固定されること", async ({
        page,
      }) => {
        await page.goto(SCROLLABLE_ARTICLE);
        await scrollToY(page, 240);
        await expect(siteHeader(page)).toHaveAttribute("data-scrolled", "true");
        await expect(siteHeader(page)).not.toHaveAttribute("data-hidden", "true");
        await expect.poll(() => headerTop(page)).toBe(0);
      });
    });
  });

  test.describe("幅 375px でのスクロール隠しと復帰", () => {
    test.use({ viewport: { width: 375, height: 812 } });

    test("幅 375px で下スクロール後に上スクロールまたは 40px 未満へ戻した場合、ヘッダーが隠れて再表示されること", async ({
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

    test("幅 375px で隠れたヘッダーにキーボードフォーカスが入った場合、即時復帰し下スクロールでも隠れないこと", async ({
      page,
    }) => {
      await page.goto(SCROLLABLE_ARTICLE);
      await scrollToY(page, 260);
      await expect(siteHeader(page)).toHaveAttribute("data-hidden", "true");
      await expect.poll(async () => (await headerTop(page)) ?? 0).toBeLessThan(0);

      await page.keyboard.press("Tab");
      await expect(siteHeaderLogo(page)).toBeFocused();
      await expect(siteHeader(page)).toHaveCSS("transition-duration", "0s");
      const immediateTop = await headerTop(page);
      expect(immediateTop).toBe(0);
      await expect(siteHeader(page)).not.toHaveAttribute("data-hidden", "true");

      await scrollToY(page, 420);
      await expect(siteHeader(page)).not.toHaveAttribute("data-hidden", "true");
      await expect.poll(() => headerTop(page)).toBe(0);
    });

    test("幅 375px で途中までスクロールして Tab と Shift+Tab でヘッダーへ移動した場合、即時復帰しつつ本文のスクロール位置が変わらないこと", async ({
      page,
    }) => {
      await page.goto(SCROLLABLE_ARTICLE);
      // constraint: 明るさのボタンは、動き出すまで Tab の順に入らない
      await expect(siteHeaderThemeButton(page)).toBeVisible();
      await scrollToY(page, 700);
      await expect(siteHeader(page)).toHaveAttribute("data-hidden", "true");
      await expect.poll(async () => (await headerTop(page)) ?? 0).toBeLessThan(0);
      const scrolledY = await currentScrollY(page);
      expect(scrolledY).toBe(700);

      await page.keyboard.press("Tab");
      await expect(siteHeaderLogo(page)).toBeFocused();
      await expect(siteHeader(page)).toHaveCSS("transition-duration", "0s");
      expect(await headerTop(page)).toBe(0);
      await expect(siteHeader(page)).not.toHaveAttribute("data-hidden", "true");
      expect(await currentScrollY(page)).toBe(scrolledY);

      for (const target of [
        articlesNavLink(page),
        playgroundNavLink(page),
        siteHeaderThemeButton(page),
      ]) {
        await page.keyboard.press("Tab");
        await expect(target).toBeFocused();
        expect(await currentScrollY(page)).toBe(scrolledY);
      }

      const firstBodyLink = articleLink(page, "シリーズの前後のリンク");
      await scrollToY(page, 0);
      await firstBodyLink.focus();
      await expect(firstBodyLink).toBeFocused();
      await scrollToY(page, 700);
      await expect(siteHeader(page)).toHaveAttribute("data-hidden", "true");
      await expect.poll(async () => (await headerTop(page)) ?? 0).toBeLessThan(0);
      const reverseStartY = await currentScrollY(page);
      expect(reverseStartY).toBe(700);

      await page.keyboard.press("Shift+Tab");
      await expect(siteHeaderThemeButton(page)).toBeFocused();
      await expect(siteHeader(page)).toHaveCSS("transition-duration", "0s");
      expect(await headerTop(page)).toBe(0);
      await expect(siteHeader(page)).not.toHaveAttribute("data-hidden", "true");
      expect(await currentScrollY(page)).toBe(reverseStartY);

      for (const target of [playgroundNavLink(page), articlesNavLink(page), siteHeaderLogo(page)]) {
        await page.keyboard.press("Shift+Tab");
        await expect(target).toBeFocused();
        expect(await currentScrollY(page)).toBe(reverseStartY);
      }
    });

    test("幅 375px で表示の設定のアニメーションをオフにした場合、下スクロールしても隠れず固定されること", async ({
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

  test.describe("幅 375px で明るさのメニューを開いているとき", () => {
    test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

    test("幅 375px でメニューを開いたまま下スクロールした場合、ヘッダーが隠れず、閉じた後は下スクロールで隠れること", async ({
      page,
    }) => {
      await page.goto(SCROLLABLE_ARTICLE);
      await siteHeaderThemeReady(page).tap();
      await expect(siteHeaderThemeButton(page)).toHaveAttribute("aria-expanded", "true");

      await scrollToY(page, 240);
      await expect(siteHeader(page)).toHaveAttribute("data-scrolled", "true");
      await expect(siteHeader(page)).not.toHaveAttribute("data-hidden", "true");
      await expect.poll(() => headerTop(page)).toBe(0);

      await page.touchscreen.tap(20, 600);
      await expect(siteHeaderThemeButton(page)).toHaveAttribute("aria-expanded", "false");
      await scrollToY(page, 400);
      await expect(siteHeader(page)).toHaveAttribute("data-hidden", "true");
    });
  });

  test.describe("幅 375px で OS の動きを減らす設定", () => {
    test.use({ viewport: { width: 375, height: 812 }, reducedMotion: "reduce" });

    test("幅 375px で OS の動きを減らす設定が有効な場合、下スクロールしてもヘッダーが隠れないこと", async ({
      page,
    }) => {
      await page.goto(SCROLLABLE_ARTICLE);
      await scrollToY(page, 260);
      await expect(siteHeader(page)).toHaveAttribute("data-scrolled", "true");
      await expect(siteHeader(page)).not.toHaveAttribute("data-hidden", "true");
      await expect.poll(() => headerTop(page)).toBe(0);
    });
  });

  test.describe("幅 375px で JavaScript を無効にしたとき", () => {
    test.use({ viewport: { width: 375, height: 812 }, javaScriptEnabled: false });

    test("幅 375px で JavaScript が無効な場合、帯と 1px 罫線が常時表示され主要リンクへ遷移できること", async ({
      page,
    }) => {
      await page.goto(SCROLLABLE_ARTICLE);
      await expect(siteHeaderBar(page)).toHaveCSS("opacity", "1");
      await expect(siteHeaderBar(page)).toHaveCSS("border-bottom-width", "1px");
      await articlesNavLink(page).click();
      await expect(page).toHaveURL(/\/articles\/?$/);
      await page.goto(SCROLLABLE_ARTICLE);
      await playgroundNavLink(page).click();
      await expect(page).toHaveURL(/\/playground\/?$/);
    });
  });
});
