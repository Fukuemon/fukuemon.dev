import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { AUTUMN_NOON } from "../../fixtures/garden-time";
import { workItems, workLinks } from "../../selectors/garden";
import {
  diagramRect,
  itemImages,
  workDescription,
  workItem,
  zoomButton,
  zoomClose,
  zoomDialog,
  zoomFocused,
  zoomImages,
  zoomTitle,
  zoomScroller,
} from "../../selectors/works";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { presetTheme } from "../../widgets/actions/preset-theme";
import { recordWorkImages } from "../../widgets/actions/record-work-images";
import { loadShownImages } from "../../widgets/waits/shown-work-images";

const DAY_GARDEN = "fukuemon.dev のトップの、秋の昼の庭";
const NIGHT_GARDEN = "fukuemon.dev のトップの、秋の夜の庭";

/** 通常のページでトップを開き、読み込んだ作品の画像のファイル名を集める */
const openWorks = async (page: Page) => {
  const loaded = recordWorkImages(page);
  await presetSettings(page, { garden: "off" });
  await page.clock.setFixedTime(AUTUMN_NOON);
  await page.goto("/");
  return loaded;
};

test.describe("ポートフォリオの作品の画像", () => {
  test.use({ viewport: { width: 1280, height: 800 }, colorScheme: "light" });

  test("画像と図は、作品ごとに代わりの文を 1 回だけ持ち、隠した側は読み上げないこと", async ({
    page,
  }) => {
    await openWorks(page);
    await expect(itemImages(page, 0)).toHaveCount(2);
    await expect(itemImages(page, 0).first()).toHaveAccessibleName(DAY_GARDEN);
    await expect(itemImages(page, 0).last()).toHaveAccessibleName(/^プレイグラウンドの画面。/);
    await expect(itemImages(page, 1)).toHaveAccessibleName(/^depwalk の実行結果。/);
    await expect(itemImages(page, 2)).toHaveCount(2);
    await expect(itemImages(page, 3)).toHaveAccessibleName(/^agent-harness の全体像。/);
  });

  test("1 枚の画像は、代わりの文とファイルと寸法を持ち、遅れて読み込むこと", async ({ page }) => {
    await openWorks(page);
    const images = itemImages(page, 2);
    await expect(images).toHaveCount(2);
    for (const [image, file, alt] of [
      [images.first(), "work-visiting-nurse-calendar", /^予定のカレンダーのデザイン案。/],
      [images.last(), "work-visiting-nurse-check", /^予定と実績の照合の結果のデザイン案。/],
    ] as const) {
      await expect(image).toHaveAccessibleName(alt);
      await expect(image).toHaveAttribute("src", new RegExp(`/_astro/${file}\\.`));
      await expect(image).toHaveAttribute("width", "1280");
      await expect(image).toHaveAttribute("height", "800");
      await expect(image).toHaveAttribute("loading", "lazy");
    }
  });

  for (const { os, picked, garden, tone, unused } of [
    { os: "light", picked: null, garden: DAY_GARDEN, tone: "light", unused: "dark" },
    { os: "dark", picked: null, garden: NIGHT_GARDEN, tone: "dark", unused: "light" },
    { os: "light", picked: "dark", garden: NIGHT_GARDEN, tone: "dark", unused: "light" },
    { os: "dark", picked: "light", garden: DAY_GARDEN, tone: "light", unused: "dark" },
  ] as const) {
    test(`OS の設定が ${os} で選んだ指定が ${picked ?? "無い"}なら、${tone} の画像だけを読み込み、拡大用の画像は読み込まないこと`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: os });
      if (picked) await presetTheme(page, picked);
      const loaded = await openWorks(page);
      await loadShownImages(page);
      await expect(itemImages(page, 0).first()).toHaveAccessibleName(garden);
      const night = tone === "dark" ? "-night" : "";
      expect([...new Set(loaded)].sort()).toStrictEqual(
        [
          `work-depwalk-${tone}`,
          `work-editor-${tone}`,
          `work-fukuemon-dev${night}`,
          "work-visiting-nurse-calendar",
          "work-visiting-nurse-check",
        ].sort(),
      );
      expect(loaded.filter((name) => name.includes(unused) || name.includes("full"))).toStrictEqual(
        [],
      );
    });
  }

  test("表示したまま OS の設定を切り替えると、読み込み直さずに画像が替わること", async ({
    page,
  }) => {
    const loaded = await openWorks(page);
    let navigations = 0;
    page.on("framenavigated", () => (navigations += 1));
    await loadShownImages(page);
    await expect(itemImages(page, 0).first()).toHaveAccessibleName(DAY_GARDEN);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(itemImages(page, 0).first()).toHaveAccessibleName(NIGHT_GARDEN);
    await expect.poll(() => loaded).toContain("work-fukuemon-dev-night");
    expect(navigations).toBe(0);
  });

  test("作品の題のリンクは同じタブで開く先を指し、題の外を押しても移動しないこと", async ({
    page,
  }) => {
    await openWorks(page);
    const hrefs = [
      "https://github.com/Fukuemon/fukuemon.dev",
      "https://github.com/Fukuemon/depwalk",
      "https://youtu.be/2rlU68ikCJs",
      "https://agent-harness-docs.emon-apps.workers.dev",
    ];
    await expect(workLinks(workItems(page))).toHaveCount(hrefs.length);
    for (const [index, href] of hrefs.entries()) {
      const link = workLinks(workItem(page, index));
      await expect(link).toHaveAttribute("href", href);
      await expect(link).not.toHaveAttribute("target", /.*/);
    }
    const requested: string[] = [];
    await page.route(
      (url) => hrefs.includes(url.href),
      (route) => {
        requested.push(route.request().url());
        return route.fulfill({ body: "", contentType: "text/html" });
      },
    );
    await workDescription(page, 0).click();
    await itemImages(page, 0).first().click();
    expect(requested).toStrictEqual([]);
    await workLinks(workItem(page, 0)).click();
    await expect.poll(() => requested).toStrictEqual([hrefs[0]]);
  });

  for (const open of ["click", "Enter", " "] as const) {
    test(`大きく見るボタンを ${open === " " ? "Space" : open} で押すと、面が開いてフォーカスが面の中に移ること`, async ({
      page,
    }) => {
      const loaded = await openWorks(page);
      if (open === "click") await zoomButton(page).click();
      else await zoomButton(page).press(open);
      await expect(zoomDialog(page)).toBeVisible();
      await expect(zoomDialog(page)).not.toHaveCSS("border-top-left-radius", "0px");
      await expect(zoomFocused(page)).toHaveCount(1);
      await expect(zoomImages(page)).toHaveCount(1);
      await expect.poll(() => loaded).toContain("work-depwalk-full-light");
      expect(loaded).not.toContain("work-depwalk-full-dark");
    });
  }

  for (const [name, close] of [
    ["閉じるボタン", (page: Page) => zoomClose(page).click()],
    ["Esc", (page: Page) => page.keyboard.press("Escape")],
  ] as const) {
    test(`面を${name}で閉じると、フォーカスが大きく見るボタンに戻ること`, async ({ page }) => {
      await openWorks(page);
      await zoomButton(page).click();
      await expect(zoomDialog(page)).toBeVisible();
      await close(page);
      await expect(zoomDialog(page)).toBeHidden();
      await expect(zoomButton(page)).toBeFocused();
    });
  }

  test("面の外を押すと閉じ、面の中を押しても閉じないこと", async ({ page }) => {
    await openWorks(page);
    await zoomButton(page).click();
    await zoomTitle(page).click();
    await expect(zoomDialog(page)).toBeVisible();
    await page.mouse.click(2, 2);
    await expect(zoomDialog(page)).toBeHidden();
  });

  test("面を開いている間は後ろのリンクにフォーカスできず、横に長い画像をキーボードで送れること", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openWorks(page);
    await zoomButton(page).click();
    const behind = workLinks(workItem(page, 0));
    await behind.evaluate((link: HTMLElement) => link.focus());
    await expect(behind).not.toBeFocused();
    const scroller = zoomScroller(page);
    await scroller.focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  });

  for (const colorScheme of ["light", "dark"] as const) {
    test(`拡大の面を開いた状態の axe の違反が 0 件であること（${colorScheme}）`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await openWorks(page);
      await zoomButton(page).click();
      await expect(zoomDialog(page)).toBeVisible();
      const result = await new AxeBuilder({ page }).include("dialog[open]").analyze();
      expect(result.violations).toStrictEqual([]);
    });
  }

  for (const width of [320, 390, 1280] as const) {
    test(`幅 ${width}px で、ページが横にはみ出さず、大きく見るボタンと閉じるボタンが 44px 以上あること`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await openWorks(page);
      const overflows = () =>
        page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
      expect(await overflows()).toBe(false);
      expect((await zoomButton(page).boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await zoomButton(page).click();
      expect((await zoomClose(page).boundingBox())?.height).toBeGreaterThanOrEqual(44);
      expect(await overflows()).toBe(false);
    });
  }

  for (const colorScheme of ["light", "dark"] as const) {
    test(`強制カラーの ${colorScheme} で、画像と面の枠が出て、図の線が文字の色になること`, async ({
      page,
    }) => {
      await page.emulateMedia({ forcedColors: "active", colorScheme });
      await openWorks(page);
      const textColor = await workDescription(page, 3).evaluate((el) => getComputedStyle(el).color);
      expect(await diagramRect(page).evaluate((el) => getComputedStyle(el).stroke)).toBe(textColor);
      const border = (el: Element) => getComputedStyle(el).borderTopStyle;
      for (const image of [itemImages(page, 0).first(), itemImages(page, 3)]) {
        expect(await image.evaluate(border)).toBe("solid");
      }
      await zoomButton(page).click();
      expect(await zoomDialog(page).evaluate(border)).toBe("solid");
    });
  }
});
