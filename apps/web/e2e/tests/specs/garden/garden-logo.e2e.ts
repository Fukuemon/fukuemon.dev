import { expect, test, type Page } from "@playwright/test";

import { gardenStage, htmlElement } from "../../selectors/garden";
import { articlesNavLink, siteHeaderLogo, siteHeaderLogoSign } from "../../selectors/site-header";
import { openStillGarden } from "../../widgets/actions/open-garden";
import { pauseClock } from "../../widgets/actions/pause-clock";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { scrollToY } from "../../widgets/actions/scroll-to-y";
import { seenBefore } from "../../widgets/actions/seen-before";

const ARTICLE = "/articles/article-elements/body-and-figure";
const BUNDLE = "**/_astro/garden-entry.adapter-*.js";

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

const luminance = (color: string) => {
  const [r = 0, g = 0, b = 0] = (color.match(/\d+/g) ?? []).slice(0, 3).map((value) => {
    const c = Number(value) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: string, b: string) => {
  const [high = 0, low = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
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

  for (const { time, colorScheme, name } of [
    { time: "day", colorScheme: "dark", name: "昼の庭をダークのテーマで開き" },
    { time: "night", colorScheme: "light", name: "夜の庭をライトのテーマで開き" },
  ] as const) {
    test(`${name}、庭が描ける前の場合、ロゴと輪がテーマの色で、ぼかしが無いこと`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await seenBefore(page);
      await presetSettings(page, { motion: "off", season: "summer", time });
      // constraint: 場面のバンドルが届かないと 6 秒でふつうのページに戻るので、時計を止める
      await page.clock.install();
      await pauseClock(page);
      await page.route(BUNDLE, () => {});
      await page.goto("/", { waitUntil: "domcontentloaded" });
      await expect(htmlElement(page)).toHaveClass(/stage-on/);
      await expect
        .poll(() => logoColor(page))
        .toBe(await resolveColor(page, "var(--app-color-text)"));
      await expect.poll(() => logoBlur(page)).toBe("none");
      await focusLogoByKeyboard(page);
      await expect(siteHeaderLogo(page)).toHaveCSS("outline-style", "solid");
      await expect(siteHeaderLogo(page)).toHaveCSS(
        "outline-color",
        await resolveColor(page, "var(--app-color-focus)"),
      );
      const clear = await resolveColor(page, "transparent");
      await expect.poll(() => logoOuterRing(page)).toContain(clear);
      await expect(htmlElement(page)).not.toHaveClass(/garden-ready/);
    });
  }

  test("庭を出していないページの場合、ロゴがテーマの色であること", async ({ page }) => {
    await page.goto(ARTICLE);
    await expect
      .poll(() => logoColor(page))
      .toBe(await resolveColor(page, "var(--app-color-text)"));
  });

  for (const time of ["day", "night"] as const) {
    test(`${time} の庭で強制カラーモードの場合、ロゴがぼかしの無いシステムの色で読め、輪が 1 本出ること`, async ({
      page,
    }) => {
      await page.emulateMedia({ forcedColors: "active" });
      await seenBefore(page);
      await presetSettings(page, { motion: "off", season: "summer", time });
      await page.goto("/");
      await expect(htmlElement(page)).toHaveClass(/garden-ready/);
      await expect.poll(() => logoColor(page)).toBe(await resolveColor(page, "LinkText"));
      await expect.poll(() => logoBlur(page)).toBe("none");
      // constraint: 庭の場面は強制カラーモードで消えるので、ロゴの背景はシステムの Canvas になる
      await expect(gardenStage(page)).toBeHidden();
      const background = await resolveColor(page, "Canvas");
      expect(contrast(await logoColor(page), background)).toBeGreaterThanOrEqual(4.5);
      await focusLogoByKeyboard(page);
      // constraint: 強制カラーモードの輪の色はブラウザが決めるので、線の形だけを見る
      await expect(siteHeaderLogo(page)).toHaveCSS("outline-style", "solid");
      await expect(siteHeaderLogo(page)).toHaveCSS("outline-width", "2px");
      await expect.poll(() => logoOuterRing(page)).toBe("none");
    });
  }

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
});
