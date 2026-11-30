import { expect, test } from "@playwright/test";
import { htmlElement } from "../../selectors/garden";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { probeFrames } from "../../widgets/actions/probe-frames";
import { probeSettle } from "../../widgets/actions/probe-settle";

test.beforeEach(() => test.slow());
test.use({ viewport: { width: 480, height: 270 }, colorScheme: "dark", trace: "off" });

for (const round of [1, 2, 3, 4]) {
  test(`probe no-trace ${round}`, async ({ page }) => {
    await presetSettings(page, { season: "summer", time: "day" });
    await probeFrames(page);
    await page.goto("/");
    await expect(htmlElement(page)).not.toHaveClass(/\bintro\b/);
    console.log(`PROBE no-trace ${round} ${await probeSettle(page)}`);
  });
}
