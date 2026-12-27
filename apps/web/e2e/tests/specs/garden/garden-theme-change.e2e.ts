import { expect, test, type Browser, type Page } from "@playwright/test";

import { waitForGardenCanvasWidth } from "../../widgets/waits/canvas-width";
import { canvasPng } from "../../widgets/actions/canvas-png";
import { isSingleColor } from "../../widgets/actions/is-single-color";
import { keepWebglFrame } from "../../widgets/actions/keep-webgl-frame";
import { meanDiff } from "../../widgets/actions/mean-diff";
import { AUTUMN_NOON } from "../../fixtures/garden-time";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { seenBefore } from "../../widgets/actions/seen-before";
import { presetTheme } from "../../widgets/actions/preset-theme";
import { siteHeaderThemeReady } from "../../selectors/site-header";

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
  // 舞う物が動くと、同じテーマの絵どうしでも差が出るので止める
  await presetSettings(page, { motion: "off" });
  await page.clock.setFixedTime(AUTUMN_NOON);
  await page.goto("/");
  await waitForGardenCanvasWidth(page, VIEWPORT.width);
  return page;
};

const shoot = (page: Page) => canvasPng(page.getByTestId("top-garden-scene"));

/** 庭の今の絵が、`same` と同じ色で、`differs` と違う色に描かれるまで待つ */
const expectDrawnAs = (page: Page, same: Buffer, differs: Buffer) =>
  expect
    .poll(async () => {
      const now = await shoot(page);
      const state = {
        singleColor: await isSingleColor(page, now),
        fromSame: await meanDiff(page, same, now),
        fromDiffers: await meanDiff(page, differs, now),
      };
      const drawn = !state.singleColor && state.fromSame < 1 && state.fromDiffers > 20;
      return drawn ? "描き直した" : JSON.stringify(state);
    })
    .toBe("描き直した");

test.describe("トップの庭", () => {
  test.describe("テーマの変更", () => {
    test("ライトで開いた後に OS のテーマをダークにした場合、庭がダークで開いたときと同じ色で描き直されること", async ({
      browser,
    }) => {
      const page = await openGarden(browser, "light");
      const light = await shoot(page);
      const darkPage = await openGarden(browser, "dark");
      const dark = await shoot(darkPage);
      const blank = [await isSingleColor(page, light), await isSingleColor(page, dark)];
      expect(blank).toStrictEqual([false, false]);

      await page.emulateMedia({ colorScheme: "dark" });
      await expectDrawnAs(page, dark, light);
    });

    test("ライトで開いた後にメニューでダークを選んだ場合、庭がダークで開いたときと同じ色で描き直されること", async ({
      browser,
    }) => {
      const page = await openGarden(browser, "light");
      const light = await shoot(page);
      const dark = await shoot(await openGarden(browser, "dark"));

      await siteHeaderThemeReady(page).click();
      await page.getByTestId("site-header-theme-dark").click();
      await expectDrawnAs(page, dark, light);
    });

    for (const { device, theme, deviceName, name } of [
      { device: "light", theme: "dark", deviceName: "ライト", name: "ダーク" },
      { device: "dark", theme: "light", deviceName: "ダーク", name: "ライト" },
    ] as const) {
      test(`端末が${deviceName}で${name}を保存している場合、強制色の間は庭が端末の色になり、解けると${name}の色になること`, async ({
        browser,
      }) => {
        const chosen = await shoot(await openGarden(browser, theme));
        const forced = await shoot(await openGarden(browser, device, { forcedColors: "active" }));
        const page = await openGarden(browser, device, { forcedColors: "active", theme });
        await expectDrawnAs(page, forced, chosen);

        await page.emulateMedia({ forcedColors: "none" });
        await expectDrawnAs(page, chosen, forced);

        await page.emulateMedia({ forcedColors: "active" });
        await expectDrawnAs(page, forced, chosen);
      });
    }
  });
});
