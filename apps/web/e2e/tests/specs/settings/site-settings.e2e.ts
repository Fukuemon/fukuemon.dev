import { expect, test, type Page } from "@playwright/test";

import { htmlElement } from "../../selectors/garden";
import { siteHeader, siteHeaderBar } from "../../selectors/site-header";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { AUTUMN_NOON } from "../../fixtures/garden-time";

const openButton = (page: Page) => page.getByTestId("top-garden-settings-open");
const panel = (page: Page) => page.getByTestId("site-settings-dialog");
const motion = (page: Page) => page.getByTestId("site-settings-dialog-motion");
const garden = (page: Page) => page.getByTestId("site-settings-dialog-garden");
const introAgain = (page: Page) => page.getByTestId("site-settings-dialog-intro-again");

const headerBarDuration = (page: Page) =>
  siteHeaderBar(page).evaluate((el) => getComputedStyle(el).transitionDuration);

/** 歯車はトップにだけある。庭を描くのを待たないよう、庭の表示をオフにしたトップを開く */
const openTop = async (page: Page) => {
  await presetSettings(page, { garden: "off" });
  await page.goto("/");
};

test.use({ viewport: { width: 1280, height: 800 }, colorScheme: "light" });

test.describe("表示の設定", () => {
  test("歯車を押した場合、設定の面が開き、2 つのスイッチが保存した値で出て、イントロをもう一度見るボタンが出ること", async ({
    page,
  }) => {
    await presetSettings(page, { motion: "off" });
    await openTop(page);
    await openButton(page).click();
    await expect(panel(page)).toBeVisible();
    await expect(motion(page)).toHaveAttribute("aria-checked", "false");
    await expect(garden(page)).toHaveAttribute("aria-checked", "false");
    await expect(introAgain(page)).toBeVisible();
    await expect(introAgain(page)).toHaveAttribute("aria-disabled", "true");
    // aria-disabled のボタンは Playwright が押せない要素として待つので、押せることを確かめずに押す
    await introAgain(page).click({ force: true });
    await expect(page).toHaveURL(/\/$/);
  });

  test("記事の一覧とプレイグラウンドの一覧を開いた場合、ヘッダーに歯車が無いこと", async ({
    page,
  }) => {
    for (const path of ["/articles", "/playground"]) {
      await page.goto(path);
      await expect(page.getByTestId("site-header")).toBeVisible();
      await expect(openButton(page)).toHaveCount(0);
    }
  });

  test("保存していない場合、季節と時間帯は自動で出て、選んだ値は読み込み直したトップの季節と時間帯になること", async ({
    page,
  }) => {
    // 選んだ値を無視しても、端末の日付と時刻が同じ季節と時間帯なら通ってしまうので、秋の昼に固定し、夏の夕を選ぶ
    await page.clock.setFixedTime(AUTUMN_NOON);
    await openTop(page);
    await openButton(page).click();
    await expect(page.getByTestId("site-settings-dialog-season-auto")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("site-settings-dialog-time-auto")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByTestId("site-settings-dialog-season-summer").click();
    await page.getByTestId("site-settings-dialog-time-evening").click();
    await expect(page.getByTestId("site-settings-dialog-season-summer")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("site-settings-dialog-season-auto")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await page.reload();
    await expect(htmlElement(page)).toHaveAttribute("data-season", "summer");
    await expect(htmlElement(page)).toHaveAttribute("data-time", "evening");
  });

  test("アニメーションをオフにした場合、ヘッダー帯の遷移が止まること", async ({ page }) => {
    await openTop(page);
    await expect.poll(() => headerBarDuration(page)).toBe("0.15s");
    await openButton(page).click();
    await motion(page).click();
    await expect(htmlElement(page)).toHaveAttribute("data-motion", "off");
    await expect.poll(() => headerBarDuration(page)).toBe("1e-05s");
  });

  test("設定を変えてから別のページを開いた場合と読み込み直した場合、変えた設定が残ること", async ({
    page,
  }) => {
    await openTop(page);
    await openButton(page).click();
    await motion(page).click();
    await page.goto("/articles");
    await expect(htmlElement(page)).toHaveAttribute("data-motion", "off");
    await expect(htmlElement(page)).toHaveAttribute("data-garden", "off");
    await expect.poll(() => headerBarDuration(page)).toBe("1e-05s");
    await page.goto("/");
    await expect(page.getByTestId("top-garden-stage")).toBeHidden();
    await page.reload();
    await openButton(page).click();
    await expect(motion(page)).toHaveAttribute("aria-checked", "false");
    await expect(garden(page)).toHaveAttribute("aria-checked", "false");
  });

  test.describe("幅 375px でアニメーションをオフにしたとき", () => {
    test.use({ viewport: { width: 375, height: 812 } });

    test("スマホ幅で下スクロールしてもヘッダーが隠れないこと", async ({ page }) => {
      await openTop(page);
      await openButton(page).click();
      await motion(page).click();
      await expect(htmlElement(page)).toHaveAttribute("data-motion", "off");
      await page.goto("/articles/article-elements/body-and-figure");
      await page.evaluate(() => window.scrollTo(0, 260));
      await expect(siteHeader(page)).not.toHaveAttribute("data-hidden", "true");
      await expect.poll(async () => (await siteHeader(page).boundingBox())?.y ?? null).toBe(0);
    });
  });

  test.describe("OS で動きを減らす設定", () => {
    test.use({ reducedMotion: "reduce" });

    test("初めて開いた場合、アニメーションの初期値がオフになること", async ({ page }) => {
      await openTop(page);
      await openButton(page).click();
      await expect(motion(page)).toHaveAttribute("aria-checked", "false");
      await expect.poll(() => headerBarDuration(page)).toBe("1e-05s");
    });

    test("アニメーションをオンにした場合、OS の設定に依らずヘッダー帯の遷移が動くこと", async ({
      page,
    }) => {
      await openTop(page);
      await openButton(page).click();
      await motion(page).click();
      await expect.poll(() => headerBarDuration(page)).toBe("0.15s");
    });
  });

  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`ハイコントラストの${colorScheme === "light" ? "ライト" : "ダーク"}`, () => {
      test.use({ forcedColors: "active", colorScheme });

      test("季節のボタンを押した場合、押したボタンが選択の色で塗られ、字はふつうの字の色のままであること", async ({
        page,
      }) => {
        await openTop(page);
        await openButton(page).click();
        const winter = page.getByTestId("site-settings-dialog-season-winter");
        await winter.click();
        await expect(winter).toHaveAttribute("aria-pressed", "true");
        // システムの色の実際の値はブラウザと OS で変わるので、同じページで同じ指定の要素を描かせて期待の値にする
        const expected = await page.evaluate(() => {
          const probe = document.createElement("div");
          probe.style.backgroundColor = "var(--app-forced-on)";
          probe.style.color = "CanvasText";
          document.body.append(probe);
          const style = getComputedStyle(probe);
          const colors = { background: style.backgroundColor, text: style.color };
          probe.remove();
          return colors;
        });
        await expect(winter).toHaveCSS("background-color", expected.background);
        await expect(winter).toHaveCSS("color", expected.text);
        await expect(page.getByTestId("site-settings-dialog-season-auto")).not.toHaveCSS(
          "background-color",
          expected.background,
        );
      });
    });
  }

  test("キーボードだけで操作した場合、歯車、設定の面、スイッチ、季節と時間帯のボタンに移れ、Esc で面が閉じて歯車にフォーカスが戻ること", async ({
    page,
  }) => {
    await openTop(page);
    await openButton(page).focus();
    await page.keyboard.press("Enter");
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(motion(page)).toBeFocused();
    await page.keyboard.press("Space");
    await expect(motion(page)).toHaveAttribute("aria-checked", "false");
    await page.keyboard.press("Tab");
    await expect(garden(page)).toBeFocused();
    for (const id of [
      "site-settings-dialog-season-auto",
      "site-settings-dialog-season-spring",
      "site-settings-dialog-season-summer",
      "site-settings-dialog-season-autumn",
      "site-settings-dialog-season-winter",
      "site-settings-dialog-time-auto",
      "site-settings-dialog-time-morning",
      "site-settings-dialog-time-day",
      "site-settings-dialog-time-evening",
      "site-settings-dialog-time-night",
    ]) {
      await page.keyboard.press("Tab");
      await expect(page.getByTestId(id)).toBeFocused();
    }
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("site-settings-dialog-time-night")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.keyboard.press("Tab");
    await expect(introAgain(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
    await expect(openButton(page)).toBeFocused();
  });
});

test.describe("触る端末の切り替え", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  for (const [name, setting, control] of [
    ["アニメーション", "motion", motion],
    ["3D 表示（WebGL）", "garden", garden],
  ] as const) {
    for (const [dx, dy] of [
      [0, -21.5],
      [0, 21.5],
      [-21.5, 0],
      [21.5, 0],
    ] as const) {
      test(`「${name}」の切り替えは、中心から ${dx}, ${dy} を押しても切り替わること`, async ({
        page,
      }) => {
        await presetSettings(page, { motion: "off", garden: "off" });
        await page.goto("/");
        await openButton(page).click();
        const box = await control(page).boundingBox();
        if (!box) throw new Error("切り替えが出ていない");
        await page.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy);
        // constraint: 3D 表示をオンにするとトップを読み込み直すので、読み込み直しても残る html の属性で確かめる
        await expect(htmlElement(page)).toHaveAttribute(`data-${setting}`, "on");
      });
    }
  }
});
