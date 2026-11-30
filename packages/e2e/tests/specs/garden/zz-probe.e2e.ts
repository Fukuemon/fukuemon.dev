import { expect, test, type Page } from "@playwright/test";
import { htmlElement } from "../../selectors/garden";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { seenBefore } from "../../widgets/actions/seen-before";
import { probeFrames, probeReport } from "../../widgets/actions/probe-frames";
import { settledCenterX } from "../../widgets/waits/settled-center-x";

test.beforeEach(() => test.slow());
test.use({ viewport: { width: 480, height: 270 }, colorScheme: "dark" });

const profileX = (page: Page) => settledCenterX(page.getByTestId("garden-card-profile"));

for (const [season, time] of [
  ["autumn", "night"],
  ["winter", "night"],
  ["summer", "night"],
  ["summer", "day"],
] as const) {
  for (const load of [false, true]) {
    test(`probe ${season} ${time} load=${load}`, async ({ page, playwright, baseURL }) => {
      const other = load
        ? await playwright.chromium.launch({
            args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
          })
        : null;
      try {
        if (other) {
          const busy = await other.newPage({ viewport: { width: 1440, height: 900 }, baseURL });
          await seenBefore(busy);
          await presetSettings(busy, { motion: "on", season: "autumn", time: "day" });
          await busy.goto("/");
          await expect(htmlElement(busy)).toHaveClass(/garden-ready/);
        }
        await presetSettings(page, { season, time });
        await probeFrames(page);
        await page.goto("/");
        await expect(htmlElement(page)).not.toHaveClass(/\bintro\b/);
        const polls: string[] = [];
        const start = Date.now();
        try {
          await expect
            .poll(async () => {
              const t = Date.now();
              const x = await profileX(page);
              polls.push(`${x === null ? "null" : x.toFixed(3)}@${Date.now() - t}ms`);
              return x !== null && Math.abs(x - 0.5) < 0.1;
            })
            .toBe(true);
        } finally {
          const report = await probeReport(page);
          console.log(
            `PROBE ${JSON.stringify({ ...report, time, load, total: Date.now() - start, polls })}`,
          );
        }
      } finally {
        await other?.close();
      }
    });
  }
}
