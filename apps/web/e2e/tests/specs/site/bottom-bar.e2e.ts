import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

import { layoutBoxes } from "../../fixtures/layout-boxes";
import {
  bottomArticlesLink,
  bottomBar,
  bottomBarLinks,
  bottomPlaygroundLink,
  lastMainLink,
  lastMainListItem,
  notFoundHeading,
  seriesTitle,
} from "../../selectors/bottom-bar";
import { htmlElement } from "../../selectors/garden";
import { bodyElement } from "../../selectors/ink-background";
import {
  articlesNavLink,
  playgroundNavLink,
  siteHeader,
  siteHeaderLandmarks,
  siteHeaderLogo,
  siteHeaderThemeButton,
  siteHeaderThemeItem,
  siteHeaderThemeReady,
} from "../../selectors/site-header";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { presetTheme } from "../../widgets/actions/preset-theme";
import { seenBefore } from "../../widgets/actions/seen-before";

const ARTICLE = "/articles/article-elements/body-and-figure";
const SERIES = "/series/article-elements";
const MISSING = "/not-found-check-path";
const BAR_PAGES = ["/articles", "/playground", SERIES, MISSING];

const scrollToEnd = (page: Page) =>
  page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

/** 本文の最後のリンクが画面の下端の内側に来るまで送る。バーを出す幅では、この位置のリンクはバーの下になる。 */
const scrollLastLinkToBottom = (page: Page) =>
  lastMainLink(page).evaluate((el) =>
    window.scrollBy(0, el.getBoundingClientRect().bottom - window.innerHeight + 4),
  );

/** 対象の全体が、画面の中で、バーの上端より上にあるか。 */
const isAboveBar = async (page: Page, target: Locator) => {
  const box = await target.boundingBox();
  const bar = await bottomBar(page).boundingBox();
  return box !== null && bar !== null && box.y >= 0 && box.y + box.height <= bar.y;
};

const setBottomSafeArea = async (page: Page, bottom: number) => {
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom } });
};

test.describe("下のバー", () => {
  test.describe("幅 390px", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("一覧を開いた場合、今いる「記事」が示され、「プレイグラウンド」を押すと移って示す先が替わること", async ({
      page,
    }) => {
      await page.goto("/articles");
      await expect(bottomArticlesLink(page)).toBeVisible();
      await expect(bottomArticlesLink(page)).toHaveAttribute("aria-current", "page");
      await expect(bottomPlaygroundLink(page)).not.toHaveAttribute("aria-current");
      await expect(bottomArticlesLink(page)).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(bottomPlaygroundLink(page)).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

      await bottomPlaygroundLink(page).click();
      await expect(page).toHaveURL(/\/playground\/?$/);
      await expect(bottomPlaygroundLink(page)).toHaveAttribute("aria-current", "page");
      await expect(bottomArticlesLink(page)).not.toHaveAttribute("aria-current");
    });

    for (const path of [ARTICLE, "/"]) {
      test(`${path} を開いた場合、下のバーが出ないこと`, async ({ page }) => {
        await page.goto(path);
        await expect(siteHeader(page)).toBeAttached();
        await expect(bottomBar(page)).toHaveCount(0);
        await expect(htmlElement(page)).not.toHaveAttribute("data-bottom-bar-page");
        await expect(bodyElement(page)).toHaveCSS("padding-bottom", "0px");
      });
    }

    for (const { path, status, heading } of [
      { path: SERIES, status: 200, heading: seriesTitle },
      { path: MISSING, status: 404, heading: notFoundHeading },
    ]) {
      test(`${path} を開いた場合、どちらにも印を付けずに、記事とプレイグラウンドへ移れること`, async ({
        page,
      }) => {
        for (const [link, url] of [
          [bottomArticlesLink, /\/articles\/?$/],
          [bottomPlaygroundLink, /\/playground\/?$/],
        ] as const) {
          const response = await page.goto(path);
          expect(response?.status()).toBe(status);
          await expect(heading(page)).toBeVisible();
          await expect(bottomArticlesLink(page)).not.toHaveAttribute("aria-current");
          await expect(bottomPlaygroundLink(page)).not.toHaveAttribute("aria-current");
          await link(page).click();
          await expect(page).toHaveURL(url);
        }
      });
    }

    test("端末の下端に安全な領域がある場合、その分だけ上にバーを置くこと", async ({ page }) => {
      await page.goto("/articles");
      const before = await bottomBar(page).boundingBox();
      await setBottomSafeArea(page, 34);
      await expect
        .poll(async () => (await bottomBar(page).boundingBox())?.y)
        .toBe((before?.y ?? 0) - 34);
    });

    test("端末の下端に安全な領域がある場合、本文の下の余白もその分だけ増えること", async ({
      page,
    }) => {
      await page.goto("/articles");
      const paddings = () =>
        page.evaluate(() => [
          Number.parseFloat(getComputedStyle(document.body).paddingBottom),
          Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom),
        ]);
      const [body = 0, scroll = 0] = await paddings();
      await setBottomSafeArea(page, 34);
      await expect.poll(paddings).toStrictEqual([body + 34, scroll + 34]);
    });

    for (const colorScheme of ["light", "dark"] as const) {
      for (const path of BAR_PAGES) {
        test(`${path} を ${colorScheme} で開いた場合、axe の違反が 0 件であること`, async ({
          page,
        }) => {
          await presetTheme(page, colorScheme);
          await page.goto(path);
          await expect(bottomBar(page)).toBeVisible();
          expect((await new AxeBuilder({ page }).analyze()).violations).toStrictEqual([]);
        });
      }
    }

    test("ハイコントラストの場合、今いる場所だけに枠が付くこと", async ({ page }) => {
      await page.emulateMedia({ forcedColors: "active" });
      await page.goto("/articles");
      await expect(bottomArticlesLink(page)).toHaveCSS("border-top-width", "2px");
      await expect(bottomPlaygroundLink(page)).toHaveCSS("border-top-width", "0px");
    });
  });

  for (const width of [320, 390]) {
    test.describe(`幅 ${width}px のヘッダー`, () => {
      test.use({ viewport: { width, height: 700 } });

      for (const path of BAR_PAGES) {
        test(`${path} を開いた場合、リンクが出ず、ロゴと明るさのボタンが右端まで残り、明るさを替えられること`, async ({
          page,
        }) => {
          await page.emulateMedia({ colorScheme: "light" });
          await page.goto(path);
          await expect(siteHeaderLogo(page)).toBeVisible();
          await expect(siteHeaderThemeButton(page)).toBeVisible();
          await expect(articlesNavLink(page)).toHaveCount(0);
          await expect(playgroundNavLink(page)).toHaveCount(0);
          await expect(siteHeaderLandmarks(page)).toHaveCount(0);
          await siteHeaderLogo(page).focus();
          await page.keyboard.press("Tab");
          await expect(siteHeaderThemeButton(page)).toBeFocused();
          const boxes = await layoutBoxes([siteHeaderLogo(page), siteHeaderThemeButton(page)]);
          expect(boxes.filter((box) => box.width < 44 || box.height < 44)).toStrictEqual([]);
          expect(boxes.filter((box) => box.x < 0 || box.right > width)).toStrictEqual([]);
          expect(new Set(boxes.map((box) => box.centerY)).size).toBe(1);
          expect(boxes[1]?.right).toBeGreaterThan(width - 24);

          await siteHeaderThemeReady(page).click();
          await siteHeaderThemeItem(page, "dark").click();
          await expect(htmlElement(page)).toHaveAttribute("data-theme", "dark");
        });
      }
    });
  }

  test.describe("幅 390px のヘッダーのリンク", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    for (const path of [ARTICLE, "/"]) {
      test(`${path} を開いた場合、ヘッダーにリンクが出ること`, async ({ page }) => {
        // constraint: 初回の訪問のトップはイントロの間ヘッダーを隠し、庭はヘッダーの出し方が違うので、平常のページにして見る
        await seenBefore(page);
        await presetSettings(page, { garden: "off" });
        await page.goto(path);
        await expect(articlesNavLink(page)).toBeVisible();
        await expect(playgroundNavLink(page)).toBeVisible();
      });
    }
  });

  test.describe("幅 390px で高さが低い画面", () => {
    test.use({ viewport: { width: 390, height: 360 } });

    for (const path of BAR_PAGES) {
      test(`${path} を一番下まで送った場合、最後の行がバーに隠れないこと`, async ({ page }) => {
        await page.goto(path);
        await scrollToEnd(page);
        await expect.poll(() => isAboveBar(page, lastMainListItem(page))).toBe(true);
      });

      test(`${path} を下端に安全な領域がある端末で一番下まで送った場合、最後の行がバーに隠れないこと`, async ({
        page,
      }) => {
        await page.goto(path);
        await setBottomSafeArea(page, 34);
        await scrollToEnd(page);
        await expect.poll(() => isAboveBar(page, lastMainListItem(page))).toBe(true);
      });

      test(`${path} で最後のリンクにフォーカスを移した場合、バーに隠れないこと`, async ({
        page,
      }) => {
        await page.goto(path);
        await scrollLastLinkToBottom(page);
        await lastMainLink(page).focus();
        await expect.poll(() => isAboveBar(page, lastMainLink(page))).toBe(true);
      });
    }

    test("一覧を下へ 40px を超えて送った場合、バーは隠れず、アイコンだけの高さで画面の下に出たままであること", async ({
      page,
    }) => {
      await page.goto("/playground");
      await page.evaluate(() => window.scrollTo(0, 200));
      await expect(siteHeader(page)).toHaveAttribute("data-hidden", "true");
      await expect
        .poll(async () => {
          const box = await bottomBar(page).boundingBox();
          return box && [box.height, 360 - (box.y + box.height)];
        })
        .toStrictEqual([48, 12]);
    });
  });

  test.describe("幅 320px", () => {
    test.use({ viewport: { width: 320, height: 640 } });

    test("各リンクが 44px 以上で、文字が切れず、横にはみ出さないこと", async ({ page }) => {
      await page.goto("/articles");
      await expect(bottomBarLinks(page)).toHaveCount(2);
      for (const link of await bottomBarLinks(page).all()) {
        const box = await link.boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(44);
        expect(box?.height).toBeGreaterThanOrEqual(44);
        expect(await link.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= 320).toBe(true);
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      ).toBe(true);
    });
  });

  test.describe("幅 768px", () => {
    test.use({ viewport: { width: 768, height: 800 } });

    test("一覧を開いた場合、下のバーが出ず、ヘッダーが出ること", async ({ page }) => {
      await page.goto("/articles");
      await expect(siteHeader(page)).toBeVisible();
      await expect(articlesNavLink(page)).toBeVisible();
      await expect(playgroundNavLink(page)).toBeVisible();
      await expect(bottomBar(page)).toBeHidden();
    });
  });

  test.describe("JavaScript が無効なとき", () => {
    test.use({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });

    test("バーのリンクで記事とプレイグラウンドを移れること", async ({ page }) => {
      await page.goto("/playground");
      await expect(articlesNavLink(page)).toHaveCount(0);
      await expect(playgroundNavLink(page)).toHaveCount(0);
      await bottomArticlesLink(page).click();
      await expect(page).toHaveURL(/\/articles\/?$/);
      await bottomPlaygroundLink(page).click();
      await expect(page).toHaveURL(/\/playground\/?$/);
    });
  });
});
