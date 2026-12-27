import { expect, test, type Locator, type Page } from "@playwright/test";

import { settingsSurface, stationsBar } from "../../selectors/garden";
import {
  siteHeader,
  siteHeaderBar,
  siteHeaderLogo,
  siteHeaderLogoSurface,
  siteHeaderThemeSurface,
} from "../../selectors/site-header";
import { openStillGarden } from "../../widgets/actions/open-garden";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { scrollToY } from "../../widgets/actions/scroll-to-y";

const ARTICLE = "/articles/article-elements/body-and-figure";

test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
test.beforeEach(() => test.slow());

const painted = (surface: Locator) =>
  surface.evaluate((el) => {
    const style = getComputedStyle(el);
    return { backdrop: style.backdropFilter, opaque: !style.backgroundColor.startsWith("rgba(") };
  });

const surfaces = (page: Page) => [
  siteHeaderBar(page),
  siteHeaderLogoSurface(page),
  siteHeaderThemeSurface(page),
  stationsBar(page),
  settingsSurface(page),
  page.getByTestId("site-settings-dialog"),
];

const headerLook = async (page: Page) => {
  await scrollToY(page, 200);
  await expect(siteHeaderBar(page)).toHaveCSS("opacity", "1");
  const box = await siteHeader(page).boundingBox();
  const logo = await siteHeaderLogo(page).evaluate((el) => getComputedStyle(el).color);
  const bar = await siteHeaderBar(page).evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.backgroundColor, s.backdropFilter, s.boxShadow, s.borderBottom, s.borderRadius];
  });
  const nav = await siteHeader(page)
    .getByRole("link", { name: "記事", exact: true })
    .evaluate((el) => {
      const s = getComputedStyle(el);
      const list = getComputedStyle(el.closest("ul") ?? el);
      return [s.color, s.fontSize, s.fontFamily, list.borderColor, list.backgroundColor];
    });
  return { box, logo, bar, nav };
};

test.describe("トップの庭の操作の面", () => {
  test("庭で 40px を超えてスクロールした場合、ヘッダーの帯が出て、40px 以内に戻ると消えること", async ({
    page,
  }) => {
    await openStillGarden(page);
    await expect(siteHeaderBar(page)).toHaveCSS("opacity", "0");
    await scrollToY(page, 200);
    await expect(siteHeader(page)).toHaveAttribute("data-scrolled", "true");
    await expect(siteHeaderBar(page)).toHaveCSS("opacity", "1");
    await scrollToY(page, 20);
    await expect(siteHeaderBar(page)).toHaveCSS("opacity", "0");
  });

  test("庭でスクロールする前の場合だけ、ロゴと明るさのボタンの後ろに面を敷くこと", async ({
    page,
  }) => {
    await openStillGarden(page);
    const backings = [siteHeaderLogoSurface(page), siteHeaderThemeSurface(page)];
    for (const backing of backings) await expect(backing).toBeVisible();
    await scrollToY(page, 200);
    for (const backing of backings) await expect(backing).toBeHidden();
    await page.goto(ARTICLE);
    for (const backing of backings) await expect(backing).toBeHidden();
  });

  test("記事からトップへ移った場合、ヘッダーの位置、高さ、文字、帯の見た目が変わらないこと", async ({
    page,
  }) => {
    await presetSettings(page, { motion: "off" });
    await page.goto(ARTICLE);
    const article = await headerLook(page);
    await openStillGarden(page);
    await expect.poll(() => headerLook(page)).toStrictEqual(article);
  });

  test("庭の操作の面は、ふつうの設定では透過ガラスであること", async ({ page }) => {
    await openStillGarden(page);
    await page.getByTestId("top-garden-settings-open").click();
    for (const surface of surfaces(page)) {
      await expect
        .poll(() => painted(surface))
        .toStrictEqual({ backdrop: "blur(8px)", opaque: false });
    }
  });

  for (const { name, feature } of [
    {
      name: "透明度を減らす設定",
      feature: { name: "prefers-reduced-transparency", value: "reduce" },
    },
    { name: "コントラストを上げる設定", feature: { name: "prefers-contrast", value: "more" } },
  ]) {
    test(`${name}の場合、ヘッダー、ロゴと明るさのボタンの後ろ、移動帯、歯車、表示の設定の面が不透明になること`, async ({
      page,
    }) => {
      const session = await page.context().newCDPSession(page);
      await session.send("Emulation.setEmulatedMedia", { features: [feature] });
      await openStillGarden(page);
      await page.getByTestId("top-garden-settings-open").click();
      for (const surface of surfaces(page)) {
        await expect.poll(() => painted(surface)).toStrictEqual({ backdrop: "none", opaque: true });
      }
    });
  }

  test("庭を出していないトップでは、歯車と表示の設定の面を透過ガラスにしないこと", async ({
    page,
  }) => {
    await presetSettings(page, { garden: "off" });
    await page.goto("/");
    await page.getByTestId("top-garden-settings-open").click();
    await expect(settingsSurface(page)).toHaveCSS("display", "contents");
    await expect
      .poll(() => painted(page.getByTestId("site-settings-dialog")))
      .toStrictEqual({ backdrop: "none", opaque: true });
  });
});
