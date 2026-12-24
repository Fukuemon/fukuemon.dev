import { expect, test, type Page } from "@playwright/test";

import {
  careerBody,
  careerHeading,
  careerSummaries,
  htmlElement,
  openCareerParagraph,
  portfolioHeading,
  profileHeading,
} from "../../selectors/garden";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { waitForPresentedFrames } from "../../widgets/waits/presented-frames";

// constraint: SwiftShader は場面の準備に数秒かかるので、テストの時間の上限を 3 倍にする
test.beforeEach(() => test.slow());
test.use({ viewport: { width: 1280, height: 720 } });

// constraint: 経歴の見出しは広い画面で縦書きになり、block は横の向きを指すので、縦の位置は inline でも指定する
/** 舞う物の無い夏の昼で新しい庭を開き、場面の準備を待つ */
async function openScrollGarden(page: Page, motion: "on" | "off" = "on") {
  await presetSettings(page, { season: "summer", time: "day", motion });
  await page.goto("/?garden=scroll");
  await expect(htmlElement(page)).toHaveClass(/garden-ready/);
}

/** 文と余白が掛からない、画面の右側の絵 */
async function sceneImage(page: Page): Promise<Buffer> {
  await waitForPresentedFrames(page);
  return page.screenshot({ clip: { x: 1100, y: 160, width: 160, height: 400 } });
}

test.describe("スクロールで進むトップの庭", () => {
  test("上から下までスクロールした場合、3 つの見出しが順に画面に入り、景色が変わること", async ({
    page,
  }) => {
    await openScrollGarden(page);
    await expect(htmlElement(page)).toHaveClass(/scroll-garden/);
    await expect(profileHeading(page)).toBeInViewport();
    const start = await sceneImage(page);
    await careerHeading(page).scrollIntoViewIfNeeded();
    await expect(careerHeading(page)).toBeInViewport();
    await portfolioHeading(page).scrollIntoViewIfNeeded();
    await expect(portfolioHeading(page)).toBeInViewport();
    await page.getByTestId("top-garden-colophon").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("top-garden-colophon-articles")).toBeInViewport();
    await expect.poll(async () => (await sceneImage(page)).equals(start)).toBe(false);
  });

  test("アニメーションがオフでスクロールした場合、近い場所が変わるまで景色は変わらず、変わると 1 度で切り替わること", async ({
    page,
  }) => {
    await openScrollGarden(page, "off");
    const start = await sceneImage(page);
    await page.mouse.wheel(0, 120);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    expect((await sceneImage(page)).equals(start)).toBe(true);
    await careerHeading(page).evaluate((el) =>
      el.scrollIntoView({ block: "center", inline: "center" }),
    );
    const career = await sceneImage(page);
    expect(career.equals(start)).toBe(false);
    const beforeY = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, 40);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(beforeY);
    expect((await sceneImage(page)).equals(career)).toBe(true);
  });

  test("アニメーションがオフで経歴を開閉した場合、スクロールしなくても余白を描き直すこと", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await openScrollGarden(page, "off");
    // constraint: Chromium は開閉の後に scrollY を動かして内容の位置を保つので、この調整を止めてスクロールの無い開閉にする(2026-12-25 に Playwright の Chromium で確認)
    await page.addStyleTag({ content: "html { overflow-anchor: none; }" });
    await page
      .getByTestId("top-garden-career")
      .evaluate((el) => el.scrollIntoView({ block: "center" }));
    const openSummary = careerSummaries(page).last();
    await openSummary.hover();
    await waitForPresentedFrames(page);
    const layout = async () => ({
      scrollY: await page.evaluate(() => window.scrollY),
      pageHeight: await page.evaluate(() => document.body.getBoundingClientRect().height),
    });
    const before = await layout();
    const bodyHeight = (await careerBody(page).boundingBox())?.height ?? 0;

    await openSummary.click();
    await expect
      .poll(async () => (await careerBody(page).boundingBox())?.height ?? 0)
      .toBeLessThan(bodyHeight);
    expect(await layout()).toStrictEqual(before);

    await waitForPresentedFrames(page);
    const afterToggle = await page.screenshot();
    await page.evaluate(() => window.dispatchEvent(new Event("scroll")));
    await waitForPresentedFrames(page);
    expect((await page.screenshot()).equals(afterToggle)).toBe(true);
  });

  test("経歴を読んでいる間に WebGL のコンテキストを失った場合、読んでいた段落を同じ高さに残し、フォーカスを保ってふつうのページに戻すこと", async ({
    page,
  }) => {
    await openScrollGarden(page);
    await careerHeading(page).evaluate((el) =>
      el.scrollIntoView({ block: "center", inline: "center" }),
    );
    const item = page.getByTestId("top-garden-career-item-0");
    await item.focus();
    await careerHeading(page).evaluate((el) =>
      el.scrollIntoView({ block: "center", inline: "center" }),
    );
    const before = await careerHeading(page).boundingBox();
    await page.getByTestId("top-garden-scene").evaluate((canvas: HTMLCanvasElement) => {
      canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    });
    await expect(htmlElement(page)).not.toHaveClass(/stage-on|scroll-garden/);
    await expect(careerHeading(page)).toBeInViewport();
    await expect(item).toBeFocused();
    const after = await careerHeading(page).boundingBox();
    expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThan(2);
  });

  for (const { condition, leaveGarden } of [
    {
      condition: "WebGL のコンテキストを失った",
      leaveGarden: (page: Page) =>
        page.getByTestId("top-garden-scene").evaluate((canvas: HTMLCanvasElement) => {
          canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
        }),
    },
    {
      condition: "設定で庭の表示をオフにした",
      leaveGarden: async (page: Page) => {
        await page.getByTestId("top-garden-settings-open").click();
        await page.getByTestId("site-settings-dialog-garden").click();
      },
    },
  ]) {
    test(`開いた経歴の段落を読んでいる間に${condition}場合、段落を同じ高さに残すこと`, async ({
      page,
    }) => {
      await openScrollGarden(page);
      const paragraph = openCareerParagraph(page);
      await paragraph.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
      const before = await paragraph.boundingBox();
      await leaveGarden(page);
      await expect(htmlElement(page)).not.toHaveClass(/stage-on|scroll-garden/);
      await expect(paragraph).toBeInViewport();
      const after = await paragraph.boundingBox();
      expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThan(2);
    });
  }

  test("記事の一覧を開いて戻った場合、読んでいた位置を表示すること", async ({ page }) => {
    await openScrollGarden(page);
    await page.getByTestId("top-garden-colophon-articles").scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.scrollY);
    await page.getByTestId("top-garden-colophon-articles").click();
    await expect(page).toHaveURL(/\/articles/);
    await page.goBack();
    await expect(htmlElement(page)).toHaveClass(/garden-ready/);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(before, -2);
  });

  test("ハイコントラストの場合、canvas を出さず、文を読めること", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await openScrollGarden(page);
    await expect(page.getByTestId("top-garden-scene")).toBeHidden();
    await expect(profileHeading(page)).toBeVisible();
  });

  for (const { width, height, size } of [
    { width: 1280, height: 720, size: "56px" },
    { width: 375, height: 812, size: "42px" },
    { width: 320, height: 640, size: "42px" },
  ]) {
    test(`幅 ${width}px で開いた場合、横スクロールが無く、名前が ${size} であること`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await openScrollGarden(page);
      await expect(profileHeading(page)).toHaveCSS("font-size", size);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    });
  }
});
