import { expect, test } from "@playwright/test";

import { htmlElement } from "../../selectors/garden";
import { itemImages, zoomButton, zoomImages } from "../../selectors/works";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { presetTheme } from "../../widgets/actions/preset-theme";
import { recordWorkImages } from "../../widgets/actions/record-work-images";
import { seenBefore } from "../../widgets/actions/seen-before";
import { loadShownImages } from "../../widgets/waits/shown-work-images";

test.describe("庭の中の作品の画像", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  for (const { time, theme, name, zoomTone } of [
    { time: "day", theme: "dark", name: /昼の庭/, zoomTone: "dark" },
    { time: "night", theme: "light", name: /夜の庭/, zoomTone: "light" },
  ] as const) {
    test(`時間帯が ${time} でテーマが ${theme} なら、庭の画像は時間帯で、拡大の面の画像はテーマで選び、時間帯の切り替えで読み込み直さずに替わること`, async ({
      page,
    }) => {
      await seenBefore(page);
      await presetSettings(page, { motion: "off", season: "autumn", time });
      await presetTheme(page, theme);
      const loaded = recordWorkImages(page);
      await page.goto("/");
      await page.waitForFunction(() => document.documentElement.classList.contains("garden-ready"));
      let navigations = 0;
      page.on("framenavigated", () => (navigations += 1));
      await loadShownImages(page);
      const tone = time === "day" ? "light" : "dark";
      const night = time === "day" ? "" : "-night";
      expect([...new Set(loaded)].sort()).toStrictEqual(
        [
          `work-depwalk-${tone}`,
          `work-editor-${tone}`,
          `work-fukuemon-dev${night}`,
          "work-visiting-nurse-calendar",
          "work-visiting-nurse-check",
        ].sort(),
      );
      const garden = itemImages(page, 0).first();
      await expect(garden).toHaveAccessibleName(name);
      const other = time === "day" ? "night" : "day";
      await htmlElement(page).evaluate((root, value) => (root.dataset["time"] = value), other);
      await expect(garden).toHaveAccessibleName(other === "night" ? /夜の庭/ : /昼の庭/);
      await zoomButton(page).evaluate((button: HTMLElement) => button.click());
      await expect(zoomImages(page)).toHaveAttribute(
        "src",
        new RegExp(`work-depwalk-full-${zoomTone}\\.`),
      );
      expect(navigations).toBe(0);
    });
  }

  for (const { time, colorScheme, name } of [
    { time: "day", colorScheme: "dark", name: /夜の庭/ },
    { time: "night", colorScheme: "light", name: /昼の庭/ },
  ] as const) {
    test(`強制カラーで時間帯が ${time} で配色が ${colorScheme} なら、庭の画像は配色のテーマで選ぶこと`, async ({
      page,
    }) => {
      await page.emulateMedia({ forcedColors: "active", colorScheme });
      await seenBefore(page);
      await presetSettings(page, { motion: "off", season: "autumn", time });
      await page.goto("/");
      await page.waitForFunction(() => document.documentElement.classList.contains("garden-ready"));
      await expect(itemImages(page, 0).first()).toHaveAccessibleName(name);
    });
  }
});
