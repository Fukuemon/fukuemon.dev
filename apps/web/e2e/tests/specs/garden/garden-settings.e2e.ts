import { expect, test } from "@playwright/test";

import { delayResponse } from "../../fixtures/delay-response";
import { htmlElement, inkSvg } from "../../selectors/garden";
import { canvasPng } from "../../widgets/actions/canvas-png";
import { keepWebglFrame } from "../../widgets/actions/keep-webgl-frame";
import { meanDiff } from "../../widgets/actions/mean-diff";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { seenBefore } from "../../widgets/actions/seen-before";
import { AUTUMN_NOON } from "../../fixtures/garden-time";
import { waitForPresentedFrames } from "../../widgets/waits/presented-frames";

// constraint: SwiftShader は場面の準備に数秒かかるので、テストの時間の上限を 3 倍にする
test.beforeEach(() => test.slow());
test.use({ viewport: { width: 480, height: 270 }, colorScheme: "light" });

/** 場面のバンドル */
const BUNDLE = "**/_astro/scroll-garden-entry.adapter-*.js";

test.describe("表示の設定とトップの庭", () => {
  test("イントロを見た後に、イントロをもう一度見るボタンを押した場合、初めての訪問と同じイントロがもう一度流れること", async ({
    page,
  }) => {
    await seenBefore(page);
    // 舞う物があると SwiftShader が描き続けて操作が遅れるので、舞う物の無い夏の昼で開く
    await presetSettings(page, { season: "summer", time: "day" });
    await page.goto("/");
    await expect(htmlElement(page)).toHaveClass(/garden-ready/);
    await expect(htmlElement(page)).not.toHaveClass(/\bintro\b/);
    await page.getByTestId("top-garden-settings-open").click();
    await page.getByTestId("site-settings-dialog-intro-again").click();
    await expect(htmlElement(page)).toHaveClass(/\bintro\b/);
    await expect(inkSvg(page)).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });

  test("開いている庭でアニメーションをオフにした場合、カメラが動く途中を見せずに次の文へ切り替わること", async ({
    page,
  }) => {
    await seenBefore(page);
    await keepWebglFrame(page);
    await presetSettings(page, { season: "summer", time: "day" });
    await page.goto("/");
    await expect(htmlElement(page)).toHaveClass(/garden-ready/);
    await page.getByTestId("top-garden-settings-open").click();
    await page.getByTestId("site-settings-dialog-motion").click();
    await page.keyboard.press("Escape");
    await waitForPresentedFrames(page, 2);
    const before = await canvasPng(page.getByTestId("top-garden-scene"));
    await page.getByTestId("top-garden-station-1").click();
    await waitForPresentedFrames(page, 2);
    const snapshot = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="top-garden-scene"]');
      const gl = canvas?.getContext("webgl2") ?? canvas?.getContext("webgl");
      if (!canvas || (gl && !gl.getContextAttributes()?.preserveDrawingBuffer)) {
        throw new Error(
          "WebGL の canvas に preserveDrawingBuffer が無い。keepWebglFrame を呼んでから開く",
        );
      }
      const content = document.querySelector<HTMLElement>("[data-garden-content]");
      const station = document.querySelector<HTMLElement>('[data-testid="top-garden-station-1"]');
      const heading = document.querySelector<HTMLElement>('[data-testid="top-garden-career"] h2');
      const rect = heading?.getBoundingClientRect();
      const inViewport =
        rect !== undefined &&
        rect.width > 0 &&
        rect.height > 0 &&
        rect.top >= 0 &&
        rect.bottom <= window.innerHeight;
      return {
        inViewport,
        ariaCurrent: station?.ariaCurrent ?? null,
        opacity: content ? getComputedStyle(content).opacity : null,
        pngDataUrl: canvas.toDataURL("image/png"),
      };
    });
    expect({
      inViewport: snapshot.inViewport,
      ariaCurrent: snapshot.ariaCurrent,
      opacity: snapshot.opacity,
    }).toStrictEqual({
      inViewport: true,
      ariaCurrent: "true",
      opacity: "1",
    });
    const rightAfter = Buffer.from(
      snapshot.pngDataUrl.slice(snapshot.pngDataUrl.indexOf(",") + 1),
      "base64",
    );
    await waitForPresentedFrames(page, 6);
    const later = await canvasPng(page.getByTestId("top-garden-scene"));
    expect(await meanDiff(page, before, rightAfter)).toBeGreaterThan(1);
    expect(await meanDiff(page, rightAfter, later)).toBeLessThan(1);
  });

  test("場面のバンドルを読み込む間に庭の表示をオフにした場合、庭を立ち上げずにふつうのページになること", async ({
    page,
  }) => {
    await seenBefore(page);
    await delayResponse(page, BUNDLE, 3000);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(htmlElement(page)).toHaveClass(/stage-on/);
    await expect(htmlElement(page)).not.toHaveClass(/scene-ready/);
    await page.evaluate(() =>
      document.querySelector<HTMLButtonElement>('[data-setting="garden"]')?.click(),
    );
    await page.waitForLoadState("load");
    expect(await page.evaluate(() => performance.now())).toBeGreaterThanOrEqual(3000);
    await expect(htmlElement(page)).not.toHaveClass(/stage-on|scroll-garden|scene-ready/);
    await expect(page.getByTestId("top-garden-stage")).toBeHidden();
  });

  test("ふつうのページのトップで庭の表示をオンにした場合、読み込み直して庭を出すこと", async ({
    page,
  }) => {
    await seenBefore(page);
    await presetSettings(page, { garden: "off" });
    await page.goto("/");
    await page.getByTestId("top-garden-settings-open").click();
    await page.getByTestId("site-settings-dialog-garden").click();
    await expect(htmlElement(page)).toHaveClass(/garden-ready/);
  });

  test("設定の面で季節を冬、時間帯を夜に選んだ場合、トップの庭が冬の夜の場面になり、読み込み直しても残り、自動に戻すと端末の日付と時刻の場面に戻ること", async ({
    page,
  }) => {
    await seenBefore(page);
    // 舞う物が動くと SwiftShader が描き続けて操作が遅れるので、アニメーションを止めて開く
    await presetSettings(page, { motion: "off" });
    await page.clock.setFixedTime(AUTUMN_NOON);
    await page.goto("/");
    await expect(htmlElement(page)).toHaveClass(/garden-ready/);
    await page.getByTestId("top-garden-settings-open").click();
    await page.getByTestId("site-settings-dialog-season-winter").click();
    await expect(htmlElement(page)).toHaveAttribute("data-season", "winter");
    await expect(htmlElement(page)).toHaveClass(/garden-ready/);
    await page.getByTestId("top-garden-settings-open").click();
    await page.getByTestId("site-settings-dialog-time-night").click();
    await expect(htmlElement(page)).toHaveAttribute("data-time", "night");
    await expect(htmlElement(page)).toHaveClass(/garden-ready/);
    await page.reload();
    await expect(htmlElement(page)).toHaveAttribute("data-season", "winter");
    await expect(htmlElement(page)).toHaveAttribute("data-time", "night");
    await expect(htmlElement(page)).toHaveClass(/garden-ready/);
    await page.getByTestId("top-garden-settings-open").click();
    await expect(page.getByTestId("site-settings-dialog-season-winter")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByTestId("site-settings-dialog-season-auto").click();
    await expect(htmlElement(page)).toHaveAttribute("data-season", "autumn");
    await expect(htmlElement(page)).toHaveClass(/garden-ready/);
    await page.getByTestId("top-garden-settings-open").click();
    await page.getByTestId("site-settings-dialog-time-auto").click();
    await expect(htmlElement(page)).toHaveAttribute("data-time", "day");
  });
});

for (const width of [320, 430]) {
  test.describe(`幅 ${width}px の庭`, () => {
    test.use({ viewport: { width, height: 640 } });

    test("庭を出した場合、右下の歯車が 3 つの文へ移るボタンと 1 列に並び、押すと表示の設定が開くこと", async ({
      page,
    }) => {
      await seenBefore(page);
      // 舞う物があると SwiftShader が描き続けて操作が遅れるので、舞う物の無い夏の昼で開く
      await presetSettings(page, { season: "summer", time: "day" });
      await page.goto("/");
      await expect(htmlElement(page)).toHaveClass(/garden-ready/);
      const first = await page.getByTestId("top-garden-station-0").boundingBox();
      const last = await page.getByTestId("top-garden-station-2").boundingBox();
      const gear = await page.getByTestId("top-garden-settings-open").boundingBox();
      expect(first?.y).toBe(gear?.y);
      expect(last?.y).toBe(gear?.y);
      expect((last?.x ?? 0) + (last?.width ?? 0)).toBeLessThanOrEqual(gear?.x ?? 0);
      expect((gear?.x ?? 0) + (gear?.width ?? 0)).toBeLessThanOrEqual(width);
      await page.getByTestId("top-garden-settings-open").click();
      await expect(page.getByTestId("site-settings-dialog")).toBeVisible();
    });
  });
}
