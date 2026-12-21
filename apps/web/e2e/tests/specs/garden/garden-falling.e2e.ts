import { expect, test, type Page } from "@playwright/test";

import { currentCards, htmlElement } from "../../selectors/garden";
import { canvasPng } from "../../widgets/actions/canvas-png";
import { keepWebglFrame } from "../../widgets/actions/keep-webgl-frame";
import { meanDiff } from "../../widgets/actions/mean-diff";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { seenBefore } from "../../widgets/actions/seen-before";
import { waitForPresentedFrames } from "../../widgets/waits/presented-frames";

// SwiftShader は場面の準備に数秒かかるので、テストの時間の上限を 3 倍にする
test.beforeEach(() => test.slow());
test.use({ viewport: { width: 960, height: 540 }, colorScheme: "light" });

const openGarden = async (
  page: Page,
  season: "summer" | "autumn" | "winter",
  time: "day" | "night",
): Promise<void> => {
  await seenBefore(page);
  await keepWebglFrame(page);
  await presetSettings(page, { motion: "on", season, time });
  await page.goto("/");
  await expect(htmlElement(page)).toHaveClass(/garden-ready/);
  // limit: canvas の画素を変えない和紙の文の 700ms の遷移も待ってから読む。直す条件: 庭を開いた直後に canvas の絵を変えるものが無いと確かめたとき
  await expect(currentCards(page)).toHaveCSS("opacity", "1");
};

/** 舞う物が動けば変わる、canvas の 2 枚の絵の差。SwiftShader は同じ場面から同じ画素を描くので、止まっていれば 0 になる */
const diffAfterFrames = async (page: Page): Promise<number> => {
  // constraint: SwiftShader の chromium では、要素のスクリーンショットの canvas の部分が場面の背景の色だけになることがあるため、canvas から読む(2026-11-29 に CI の job 141201064939 の trace で確認)
  const canvas = page.getByTestId("top-garden-scene");
  const before = await canvasPng(canvas);
  await waitForPresentedFrames(page, 10);
  return meanDiff(page, before, await canvasPng(canvas));
};

/**
 * 表示の設定のアニメーションのスイッチを、キーボードで 1 回押し、`data-motion` が `to` になったことを確認して、設定の面を閉じる。
 * このファイルのテストでは、ポインタを動かさない。動かすと、アニメーションがオンの間、カメラがポインタの位置へ寄り、舞う物が止まっていても庭の絵が変わる。
 */
const toggleMotion = async (page: Page, to: "on" | "off"): Promise<void> => {
  await page.getByTestId("top-garden-settings-open").press("Enter");
  await page.getByTestId("site-settings-dialog-motion").press("Space");
  await expect(htmlElement(page)).toHaveAttribute("data-motion", to);
  await page.keyboard.press("Escape");
  await waitForPresentedFrames(page, 3);
};

test.describe("トップの庭の舞う物", () => {
  test("季節を冬、時間帯を夜にして開いた場合、雪が舞い続けること", async ({ page }) => {
    await openGarden(page, "winter", "night");
    expect(await diffAfterFrames(page)).toBeGreaterThan(0);
  });

  test("季節を秋、時間帯を昼にして開いた場合、紅葉が舞い続けること", async ({ page }) => {
    await openGarden(page, "autumn", "day");
    expect(await diffAfterFrames(page)).toBeGreaterThan(0);
  });

  test("季節を夏、時間帯を昼にして開いた場合、舞う物が出ず、庭の絵が動かないこと", async ({
    page,
  }) => {
    await openGarden(page, "summer", "day");
    expect(await diffAfterFrames(page)).toBe(0);
  });

  test("季節を夏、時間帯を夜にして開いた場合、蛍が動き続けること", async ({ page }) => {
    await openGarden(page, "summer", "night");
    expect(await diffAfterFrames(page)).toBeGreaterThan(0);
  });

  test("雪が舞う庭で、表示の設定のアニメーションをオフにした場合、庭を出したまま舞う物が止まること", async ({
    page,
  }) => {
    await openGarden(page, "winter", "night");
    await toggleMotion(page, "off");
    await expect(htmlElement(page)).toHaveClass(/garden-ready/);
    expect(await diffAfterFrames(page)).toBe(0);
  });

  test("アニメーションをオフにして止めた雪を、オンに戻した場合、雪がまた舞うこと", async ({
    page,
  }) => {
    await openGarden(page, "winter", "night");
    await toggleMotion(page, "off");
    await toggleMotion(page, "on");
    expect(await diffAfterFrames(page)).toBeGreaterThan(0);
  });
});
