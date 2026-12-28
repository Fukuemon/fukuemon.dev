import { expect, test, type Page } from "@playwright/test";

import { htmlElement } from "../../selectors/garden";
import { articlesNavLink, siteHeaderLogo, siteHeaderLogoSign } from "../../selectors/site-header";
import { openStillGarden } from "../../widgets/actions/open-garden";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { scrollToY } from "../../widgets/actions/scroll-to-y";
import { seenBefore } from "../../widgets/actions/seen-before";

const ARTICLE = "/articles/article-elements/body-and-figure";

// constraint: 庭の昼の暗い字と見分けるため、字の明るいダークのテーマで比べる
test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" });
test.beforeEach(() => test.slow());

const logoColor = (page: Page) => siteHeaderLogo(page).evaluate((el) => getComputedStyle(el).color);

const resolveColor = (page: Page, value: string) =>
  page.evaluate((v) => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.color = v;
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, value);

const logoBlur = (page: Page) =>
  siteHeaderLogoSign(page).evaluate((el) => getComputedStyle(el).filter);

const logoOuterRing = (page: Page) =>
  siteHeaderLogo(page).evaluate((el) => getComputedStyle(el, "::after").boxShadow);

const focusLogoByKeyboard = async (page: Page) => {
  await articlesNavLink(page).focus();
  await page.keyboard.press("Shift+Tab");
  await expect(siteHeaderLogo(page)).toBeFocused();
};

const expectSingleRing = async (page: Page) => {
  await expect(siteHeaderLogo(page)).toHaveCSS("outline-style", "solid");
  await expect(siteHeaderLogo(page)).toHaveCSS("outline-width", "2px");
  await expect(siteHeaderLogo(page)).toHaveCSS("outline-color", await logoColor(page));
};

test.describe("庭の上のロゴの色", () => {
  for (const time of ["morning", "day", "evening", "night"] as const) {
    test(`${time} の庭でスクロールする前の場合、ロゴが本文の文字の色になり、帯が出るとテーマの色に戻ること`, async ({
      page,
    }) => {
      await seenBefore(page);
      await presetSettings(page, { motion: "off", season: "summer", time });
      await page.goto("/");
      await expect(htmlElement(page)).toHaveClass(/garden-ready/);
      const garden = await resolveColor(page, "var(--scroll-text)");
      const theme = await resolveColor(page, "var(--app-color-text)");
      await expect.poll(() => logoColor(page)).toBe(garden);
      await scrollToY(page, 200);
      await expect.poll(() => logoColor(page)).toBe(theme);
      await scrollToY(page, 0);
      await expect.poll(() => logoColor(page)).toBe(garden);
    });
  }

  test("表示の設定で時間帯を夜に替えた場合、ロゴの色が追従すること", async ({ page }) => {
    await openStillGarden(page);
    const day = await logoColor(page);
    await page.getByTestId("top-garden-settings-open").click();
    await page.getByTestId("site-settings-dialog-time-night").click();
    await expect(htmlElement(page)).toHaveAttribute("data-time", "night");
    await expect(htmlElement(page)).toHaveClass(/garden-ready/);
    await expect.poll(async () => (await logoColor(page)) === day).toBe(false);
    await expect.poll(() => logoColor(page)).toBe(await resolveColor(page, "var(--scroll-text)"));
  });

  for (const [time, token] of [
    ["day", "--app-color-garden-ink-day"],
    ["night", "--app-color-garden-ink-night"],
  ] as const) {
    test(`${time} の庭で本文の文字の色が入る前の場合、ロゴが時間帯のトークンの色になること`, async ({
      page,
    }) => {
      await seenBefore(page);
      await presetSettings(page, { motion: "off", season: "summer", time });
      await page.goto("/");
      await expect(htmlElement(page)).toHaveClass(/garden-ready/);
      await page.evaluate(() => document.documentElement.style.removeProperty("--scroll-text"));
      await expect.poll(() => logoColor(page)).toBe(await resolveColor(page, `var(${token})`));
    });
  }

  test("庭を出していないページの場合、ロゴがテーマの色であること", async ({ page }) => {
    await page.goto(ARTICLE);
    await expect
      .poll(() => logoColor(page))
      .toBe(await resolveColor(page, "var(--app-color-text)"));
  });

  test("強制カラーモードの場合、ロゴがシステムの色になること", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await openStillGarden(page);
    await expect.poll(() => logoColor(page)).toBe(await resolveColor(page, "LinkText"));
  });

  for (const time of ["morning", "day", "evening", "night"] as const) {
    test(`${time} の庭でスクロールする前の場合、ロゴのぼかしと外側の輪が余白の色になること`, async ({
      page,
    }) => {
      await seenBefore(page);
      await presetSettings(page, { motion: "off", season: "summer", time });
      await page.goto("/");
      await expect(htmlElement(page)).toHaveClass(/garden-ready/);
      const margin = await resolveColor(page, "var(--scroll-margin-color)");
      await expect.poll(() => logoBlur(page)).toContain(`drop-shadow(${margin}`);
      await focusLogoByKeyboard(page);
      await expectSingleRing(page);
      await expect.poll(() => logoOuterRing(page)).toContain(margin);
      await scrollToY(page, 200);
      await expect.poll(() => logoBlur(page)).toBe("none");
    });
  }

  test("余白の色が入る前の場合、ぼかしと外側の輪が無く、ロゴの色の輪が出ること", async ({
    page,
  }) => {
    await openStillGarden(page);
    await page.evaluate(() =>
      document.documentElement.style.removeProperty("--scroll-margin-color"),
    );
    await focusLogoByKeyboard(page);
    await expectSingleRing(page);
    const clear = await resolveColor(page, "transparent");
    await expect.poll(() => logoBlur(page)).toContain(`drop-shadow(${clear}`);
    await expect.poll(() => logoOuterRing(page)).toContain(clear);
  });
});
