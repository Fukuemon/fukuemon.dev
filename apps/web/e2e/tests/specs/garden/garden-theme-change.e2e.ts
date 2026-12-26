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

const VIEWPORT = { width: 1440, height: 900 };

const openGarden = async (browser: Browser, colorScheme: "light" | "dark") => {
  const page = await browser.newPage({ viewport: VIEWPORT, colorScheme });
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
  });
});
