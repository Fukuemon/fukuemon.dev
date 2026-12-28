import { expect, test, type Locator, type Page } from "@playwright/test";

import { htmlElement, settingsSurface, stations, stationsBar } from "../../selectors/garden";
import {
  articlesNavLink,
  siteHeader,
  siteHeaderBar,
  siteHeaderLogo,
  siteHeaderThemeSurface,
} from "../../selectors/site-header";
import { openStillGarden } from "../../widgets/actions/open-garden";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { scrollToY } from "../../widgets/actions/scroll-to-y";
import { waitForPresentedFrames } from "../../widgets/waits/presented-frames";

const ARTICLE = "/articles/article-elements/body-and-figure";

test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
test.beforeEach(() => test.slow());

const resolveColor = (page: Page, value: string) =>
  page.evaluate((v) => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.color = v;
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, value);

const painted = (surface: Locator) =>
  surface.evaluate((el) => {
    const style = getComputedStyle(el);
    return { backdrop: style.backdropFilter, opaque: !style.backgroundColor.startsWith("rgba(") };
  });

const surfaces = (page: Page) => [
  siteHeaderBar(page),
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
  const nav = await articlesNavLink(page).evaluate((el) => {
    const s = getComputedStyle(el);
    const list = getComputedStyle(el.closest("ul") ?? el);
    return [s.color, s.fontSize, s.fontFamily, list.borderColor, list.backgroundColor];
  });
  return { box, logo, bar, nav };
};

test.describe("トップの庭の操作の面", () => {
  test("庭で 40px を超えてスクロールした場合、明るさのボタンの後ろの面がヘッダーの帯に入れ替わり、40px に戻すと元に戻ること", async ({
    page,
  }) => {
    await openStillGarden(page);
    const expectBacking = async () => {
      await expect(siteHeader(page)).not.toHaveAttribute("data-scrolled");
      await expect(siteHeaderBar(page)).toHaveCSS("opacity", "0");
      await expect(siteHeaderThemeSurface(page)).toBeVisible();
    };
    await scrollToY(page, 40);
    // constraint: scroll の処理の前に確かめると、処理が誤っていても通るので、フレームを待つ
    await waitForPresentedFrames(page);
    await expectBacking();
    await scrollToY(page, 41);
    await expect(siteHeader(page)).toHaveAttribute("data-scrolled", "true");
    await expect(siteHeaderBar(page)).toHaveCSS("opacity", "1");
    await expect(siteHeaderThemeSurface(page)).toBeHidden();
    await scrollToY(page, 40);
    await expectBacking();
  });

  test("記事を開いた場合、明るさのボタンの後ろに面を敷かないこと", async ({ page }) => {
    await page.goto(ARTICLE);
    await expect(siteHeaderThemeSurface(page)).toBeHidden();
  });

  test("ライトのテーマで夜の庭を開いた場合、移動帯と歯車がサイトのテーマの色で、今いる場所のボタンだけが太字と薄い緑の地になること", async ({
    page,
  }) => {
    await presetSettings(page, { time: "night" });
    await openStillGarden(page);
    await expect(htmlElement(page)).toHaveAttribute("data-time", "night");
    const text = await resolveColor(page, "var(--app-color-text)");
    const glass = await resolveColor(page, "var(--app-color-surface-glass)");
    const primary = await resolveColor(page, "var(--app-color-primary-surface)");
    for (const surface of [stationsBar(page), settingsSurface(page)]) {
      await expect(surface).toHaveCSS("background-color", glass);
    }
    await expect(page.getByTestId("top-garden-settings-open")).toHaveCSS("color", text);
    for (const stop of await stations(page).all()) {
      await expect(stop).toHaveCSS("color", text);
    }
    await expect
      .poll(() =>
        stations(page).evaluateAll((els) =>
          els.map((el) => {
            const before = getComputedStyle(el, "::before");
            return [
              getComputedStyle(el).fontWeight,
              before.content === "none" ? "none" : before.backgroundColor,
            ];
          }),
        ),
      )
      .toStrictEqual([
        ["700", primary],
        ["400", "none"],
        ["400", "none"],
      ]);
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
    test(`${name}の場合、ヘッダー、明るさのボタンの後ろ、移動帯、歯車、表示の設定の面が不透明になること`, async ({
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
