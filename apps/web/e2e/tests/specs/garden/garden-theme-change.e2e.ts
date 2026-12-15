import { expect, test, type Browser, type Page } from "@playwright/test";

import { waitForGardenCanvasWidth } from "../../widgets/waits/canvas-width";
import { canvasPng } from "../../widgets/actions/canvas-png";
import { isSingleColor } from "../../widgets/actions/is-single-color";
import { keepWebglFrame } from "../../widgets/actions/keep-webgl-frame";
import { meanDiff } from "../../widgets/actions/mean-diff";
import { AUTUMN_NOON } from "../../fixtures/garden-time";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { seenBefore } from "../../widgets/actions/seen-before";

const VIEWPORT = { width: 1440, height: 900 };

const openGarden = async (browser: Browser, colorScheme: "light" | "dark") => {
  const page = await browser.newPage({ viewport: VIEWPORT, colorScheme });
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
      await expect
        .poll(async () => {
          const switched = await shoot(page);
          const state = {
            singleColor: await isSingleColor(page, switched),
            fromLight: await meanDiff(page, light, switched),
            fromDark: await meanDiff(page, dark, switched),
          };
          const redrawn = !state.singleColor && state.fromLight > 20 && state.fromDark < 1;
          return redrawn ? "描き直した" : JSON.stringify(state);
        })
        .toBe("描き直した");
    });
  });
});
