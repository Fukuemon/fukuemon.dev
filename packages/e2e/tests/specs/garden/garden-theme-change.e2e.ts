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

const shoot = (page: Page) => canvasPng(page.getByTestId("garden-canvas"));

test.describe("トップの庭", () => {
  test.describe("テーマの変更", () => {
    test("ライトで開いた後に OS のテーマをダークにした場合、庭がダークで開いたときと同じ色で描き直されること", async ({
      browser,
    }) => {
      const page = await openGarden(browser, "light");
      const light = await shoot(page);
      await page.emulateMedia({ colorScheme: "dark" });
      await page.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
      );
      const switched = await shoot(page);

      const darkPage = await openGarden(browser, "dark");
      const dark = await shoot(darkPage);

      const blank = await Promise.all(
        [light, switched, dark].map((png) => isSingleColor(page, png)),
      );
      expect(blank).toStrictEqual([false, false, false]);
      expect(await meanDiff(page, light, switched)).toBeGreaterThan(20);
      expect(await meanDiff(page, dark, switched)).toBeLessThan(1);
    });
  });
});
