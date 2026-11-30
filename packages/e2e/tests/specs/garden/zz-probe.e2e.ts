import { expect, test } from "@playwright/test";
import { htmlElement } from "../../selectors/garden";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { probeFrames } from "../../widgets/actions/probe-frames";
import { probeSettle } from "../../widgets/actions/probe-settle";

test.beforeEach(() => test.slow());
test.use({ viewport: { width: 480, height: 270 }, colorScheme: "dark" });

for (const round of [1, 2]) {
  for (const ink of ["base", "no-ink"] as const) {
    test(`probe ${ink} ${round}`, async ({ page }) => {
      await presetSettings(page, { season: "summer", time: "day" });
      await probeFrames(page);
      if (ink === "no-ink") {
        await page.addInitScript(() => {
          const sheet = new CSSStyleSheet();
          sheet.replaceSync("html.enter .ink-gate { display: none !important; }");
          document.adoptedStyleSheets = [sheet];
        });
      }
      await page.goto("/");
      await expect(htmlElement(page)).not.toHaveClass(/\bintro\b/);
      console.log(`PROBE ${ink} ${round} ${await probeSettle(page)}`);
    });
  }
}
