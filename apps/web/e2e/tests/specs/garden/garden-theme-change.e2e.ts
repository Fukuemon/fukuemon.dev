import { expect, test, type Browser, type Page } from "@playwright/test";

import { waitForGardenCanvasWidth } from "../../widgets/waits/canvas-width";
import { waitForPresentedFrames } from "../../widgets/waits/presented-frames";
import { canvasPng } from "../../widgets/actions/canvas-png";
import { isSingleColor } from "../../widgets/actions/is-single-color";
import { keepWebglFrame } from "../../widgets/actions/keep-webgl-frame";
import { meanDiff } from "../../widgets/actions/mean-diff";
import { AUTUMN_NOON } from "../../fixtures/garden-time";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { seenBefore } from "../../widgets/actions/seen-before";
import { presetTheme } from "../../widgets/actions/preset-theme";
import { htmlElement } from "../../selectors/garden";
import { siteHeaderThemeMenu, siteHeaderThemeReady } from "../../selectors/site-header";

const VIEWPORT = { width: 1440, height: 900 };

const openGarden = async (
  browser: Browser,
  colorScheme: "light" | "dark",
  {
    forcedColors = "none",
    theme,
  }: { forcedColors?: "active" | "none"; theme?: "light" | "dark" } = {},
) => {
  const page = await browser.newPage({ viewport: VIEWPORT, colorScheme, forcedColors });
  if (theme) await presetTheme(page, theme);
  await seenBefore(page);
  await keepWebglFrame(page);
  await presetSettings(page, { motion: "off" });
  await page.clock.setFixedTime(AUTUMN_NOON);
  await page.goto("/");
  await waitForGardenCanvasWidth(page, VIEWPORT.width);
  await waitForPresentedFrames(page);
  return page;
};

const shoot = (page: Page) => canvasPng(page.getByTestId("top-garden-scene"));

test.describe("トップの庭", () => {
  test.describe("テーマの変更", () => {
    test("ライトで開いた後に OS のテーマをダークにしても、庭の絵が変わらずダークで開いたときと同じであること", async ({
      browser,
    }) => {
      const page = await openGarden(browser, "light");
      const light = await shoot(page);
      const darkPage = await openGarden(browser, "dark");
      const dark = await shoot(darkPage);
      expect([await isSingleColor(page, light), await isSingleColor(page, dark)]).toStrictEqual([
        false,
        false,
      ]);
      expect(await meanDiff(page, light, dark)).toBeLessThan(1);

      await page.emulateMedia({ colorScheme: "dark" });
      await waitForPresentedFrames(page, 4);
      const switched = await shoot(page);
      expect(await isSingleColor(page, switched)).toBe(false);
      expect(await meanDiff(page, light, switched)).toBeLessThan(1);
      expect(await meanDiff(page, dark, switched)).toBeLessThan(1);
    });

    test("ライトで開いた後にメニューでダークを選んでも、庭の絵が変わらないこと", async ({
      browser,
    }) => {
      const page = await openGarden(browser, "light");
      const light = await shoot(page);

      await siteHeaderThemeReady(page).click();
      await page.getByTestId("site-header-theme-dark").click();
      await expect(htmlElement(page)).toHaveAttribute("data-theme", "dark");
      await waitForPresentedFrames(page, 4);
      const switched = await shoot(page);
      expect(await isSingleColor(page, switched)).toBe(false);
      expect(await meanDiff(page, light, switched)).toBeLessThan(1);
    });

    test("同じ時間帯の庭では、ライトとダークのどちらを選んでも、開いたメニューの影が同じであること", async ({
      browser,
    }) => {
      const page = await openGarden(browser, "light");
      const menu = siteHeaderThemeMenu(page);
      const openWith = async (theme: "light" | "dark") => {
        await siteHeaderThemeReady(page).click();
        await page.getByTestId(`site-header-theme-${theme}`).click();
        await expect(htmlElement(page)).toHaveAttribute("data-theme", theme);
        await siteHeaderThemeReady(page).click();
        await expect(menu).toBeVisible();
      };

      await openWith("light");
      await expect(menu).not.toHaveCSS("box-shadow", "none");
      const light = await menu.evaluate((el) => getComputedStyle(el).boxShadow);
      await siteHeaderThemeReady(page).click();

      await openWith("dark");
      await expect(menu).toHaveCSS("box-shadow", light);
    });

    for (const { device, theme, deviceName, name } of [
      { device: "light", theme: "dark", deviceName: "ライト", name: "ダーク" },
      { device: "dark", theme: "light", deviceName: "ダーク", name: "ライト" },
    ] as const) {
      test(`端末が${deviceName}で${name}を保存している場合、強制色の間は庭の絵を出さず、解けると保存していないときと同じ色で出ること`, async ({
        browser,
      }) => {
        const unsaved = await shoot(await openGarden(browser, device));
        const page = await openGarden(browser, device, { forcedColors: "active", theme });
        const scene = page.getByTestId("top-garden-scene");
        await expect(scene).toBeHidden();

        await page.emulateMedia({ forcedColors: "none" });
        await expect(scene).toBeVisible();
        await expect(htmlElement(page)).toHaveAttribute("data-theme", theme);
        await waitForPresentedFrames(page, 4);
        const lifted = await shoot(page);
        expect(await isSingleColor(page, lifted)).toBe(false);
        expect(await meanDiff(page, unsaved, lifted)).toBeLessThan(1);

        await page.emulateMedia({ forcedColors: "active" });
        await expect(scene).toBeHidden();
      });
    }
  });
});
