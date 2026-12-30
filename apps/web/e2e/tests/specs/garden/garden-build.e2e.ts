import { expect, test, type Page } from "@playwright/test";

import { AUTUMN_NOON } from "../../fixtures/garden-time";
import { gardenContent, htmlElement, profileHeading } from "../../selectors/garden";
import { disableSceneTimeout, holdBuild, releaseBuild } from "../../widgets/actions/hold-build";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { seenBefore } from "../../widgets/actions/seen-before";

// constraint: SwiftShader は場面の準備に数秒かかるので、テストの時間の上限を 3 倍にする
test.beforeEach(() => test.slow());
test.use({ viewport: { width: 480, height: 270 }, colorScheme: "light" });

const scene = (page: Page) => page.getByTestId("top-garden-scene");

/** 組み立ての途中で止まった状態まで開く */
const openHeld = async (page: Page) => {
  await holdBuild(page);
  await page.goto("/");
  await expect(htmlElement(page)).toHaveClass(/scene-building/);
};

const marked = (page: Page, name: string) =>
  page.evaluate((mark) => performance.getEntriesByName(mark).length, name);

const expectPlainPage = async (page: Page) => {
  await expect(htmlElement(page)).not.toHaveClass(/stage-on|intro|scene-building|scene-ready/);
  await expect(gardenContent(page)).toHaveCSS("opacity", "1");
};

const expectIntroHidden = async (page: Page) => {
  await expect(htmlElement(page)).toHaveClass(/\bintro\b/);
  await expect(gardenContent(page)).toHaveCSS("opacity", "0");
};

test.describe("庭の組み立ての途中", () => {
  test("6 秒が過ぎた場合、庭を出す状態を保ち、再開すると庭が出ること", async ({ page }) => {
    await seenBefore(page);
    await presetSettings(page, { season: "summer", time: "day" });
    await page.clock.install({ time: AUTUMN_NOON });
    await openHeld(page);
    await page.clock.fastForward(7_000);
    await expect(htmlElement(page)).toHaveClass(/stage-on/);
    await expect(htmlElement(page)).toHaveClass(/scene-building/);
    await releaseBuild(page);
    await expect(htmlElement(page)).toHaveClass(/garden-ready/);
    await page.clock.fastForward(200);
    await expect(htmlElement(page)).toHaveClass(/stage-on/);
  });

  for (const visit of ["初めて", "2 回目"] as const) {
    /** 開いて組み立てを止める。初めての訪問では、本文を透かしたイントロの状態であることも確かめる */
    const openVisit = async (page: Page) => {
      await disableSceneTimeout(page);
      if (visit === "2 回目") await seenBefore(page);
      await openHeld(page);
      if (visit === "初めて") await expectIntroHidden(page);
    };

    test(`${visit}の訪問で WebGL のコンテキストを失った場合、ふつうのページになること`, async ({
      page,
    }) => {
      await openVisit(page);
      await scene(page).evaluate(async (canvas: HTMLCanvasElement) => {
        const lost = new Promise((resolve) => {
          canvas.addEventListener("webglcontextlost", resolve, { once: true });
        });
        canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
        await lost;
      });
      await releaseBuild(page);
      await expectPlainPage(page);
    });

    test(`${visit}の訪問で Canvas 2D の処理が例外を投げた場合、ふつうのページになること`, async ({
      page,
    }) => {
      await page.addInitScript(() => {
        CanvasRenderingContext2D.prototype.createRadialGradient = () => {
          throw new Error("Canvas 2D の失敗");
        };
      });
      await openVisit(page);
      await releaseBuild(page);
      await expectPlainPage(page);
    });
  }

  test("墨の絵の読み込みの失敗が届いた場合、ふつうのページになり、場面の準備をしないこと", async ({
    page,
  }) => {
    await disableSceneTimeout(page);
    await openHeld(page);
    await expectIntroHidden(page);
    await page.evaluate(() => document.documentElement.classList.add("ink-failed"));
    await releaseBuild(page);
    await expectPlainPage(page);
    expect(await marked(page, "garden-scene-ready")).toBe(0);
  });

  test("庭の表示をオフにした場合、ふつうのページになり、場面の準備をしないこと", async ({
    page,
  }) => {
    await disableSceneTimeout(page);
    await seenBefore(page);
    await openHeld(page);
    await page.evaluate(() =>
      document.querySelector<HTMLButtonElement>('[data-setting="garden"]')?.click(),
    );
    await releaseBuild(page);
    await expectPlainPage(page);
    expect(await marked(page, "garden-scene-ready")).toBe(0);
  });

  test("アニメーションをオフにした場合、色を差さずに庭の最後の状態になること", async ({ page }) => {
    await presetSettings(page, { season: "summer", time: "day" });
    await openHeld(page);
    await page.evaluate(() =>
      document.querySelector<HTMLButtonElement>('[data-setting="motion"]')?.click(),
    );
    await releaseBuild(page);
    await expect(htmlElement(page)).toHaveClass(/garden-ready/);
    await expect(htmlElement(page)).not.toHaveClass(/\bintro\b|\benter\b/);
    expect(await marked(page, "garden-enter")).toBe(0);
  });

  test("2 回目の訪問で何もしない場合、描く前の canvas を隠し、本文を読めること", async ({
    page,
  }) => {
    await seenBefore(page);
    await openHeld(page);
    await expect(scene(page)).toBeHidden();
    await expect(profileHeading(page)).toBeVisible();
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
  });

  for (const key of ["Escape", "Tab"]) {
    test(`初めての訪問で ${key} を押した場合、準備の後にイントロを飛ばすこと`, async ({ page }) => {
      await presetSettings(page, { season: "summer", time: "day" });
      await openHeld(page);
      await page.keyboard.press(key);
      await releaseBuild(page);
      await expect(htmlElement(page)).toHaveClass(/garden-ready/);
      await expect(htmlElement(page)).not.toHaveClass(/\bintro\b|\benter\b/);
      expect(await marked(page, "garden-enter")).toBe(0);
      expect(await marked(page, "garden-intro-done")).toBe(1);
    });
  }
});
