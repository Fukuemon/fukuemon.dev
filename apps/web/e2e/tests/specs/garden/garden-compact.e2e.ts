import { expect, test, type Page } from "@playwright/test";

import { htmlElement, stationLabel, stations } from "../../selectors/garden";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { scrollThrough } from "../../widgets/actions/scroll-to";
import { seenBefore } from "../../widgets/actions/seen-before";

// constraint: SwiftShader は場面の準備に数秒かかるので、テストの時間の上限を 3 倍にする
test.beforeEach(() => test.slow());

async function openGarden(page: Page) {
  await seenBefore(page);
  await presetSettings(page, { season: "summer", time: "day", motion: "off" });
  await page.goto("/");
  await expect(htmlElement(page)).toHaveClass(/garden-ready/);
}

const gear = (page: Page) => page.getByTestId("top-garden-settings-open");

const shape = (page: Page) =>
  page.evaluate(() => {
    const size = (el: Element) => {
      const box = el.getBoundingClientRect();
      return [Math.round(box.width), Math.round(box.height)];
    };
    const nav = document.querySelector("[data-garden-nav]");
    return {
      bar: size(nav?.firstElementChild ?? document.body),
      items: [...(nav?.querySelectorAll("button") ?? [])].map(size),
      gear: size(document.querySelector("[data-top-footer] button") ?? document.body),
    };
  });

const compactShape = {
  bar: [204, 48],
  items: [
    [64, 44],
    [64, 44],
    [64, 44],
  ],
  gear: [48, 48],
};

// constraint: 寸法は遷移の始まりでは変わる前の値なので、属性も確かめる
const expectCompact = async (page: Page) => {
  await expect(htmlElement(page)).toHaveAttribute("data-bar-compact", "");
  await expect.poll(() => shape(page)).toStrictEqual(compactShape);
};

const expectExpanded = async (page: Page) => {
  await expect(htmlElement(page)).not.toHaveAttribute("data-bar-compact");
  await expect.poll(async () => (await shape(page)).gear).toStrictEqual([58, 58]);
};

for (const width of [320, 390]) {
  test.describe(`幅 ${width}px の庭の縮む下のナビ`, () => {
    test.use({ viewport: { width, height: 640 } });

    test("下へ送ると帯と歯車が縮み、名前は残り、上へ送ると戻ること", async ({ page }) => {
      await openGarden(page);
      await scrollThrough(page, 100);
      await expectCompact(page);
      for (const [i, name] of ["プロフィール", "経歴", "ポートフォリオ"].entries()) {
        await expect(stations(page).nth(i)).toHaveAccessibleName(name);
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      ).toBe(true);
      await scrollThrough(page, 90);
      await expectExpanded(page);
    });

    test("縮んだ形は、強制カラーでも項目の幅がそろうこと", async ({ page }) => {
      await openGarden(page);
      await scrollThrough(page, 100);
      await expectCompact(page);
      await page.emulateMedia({ forcedColors: "active" });
      await expect(stations(page).nth(0)).toHaveCSS("border-top-width", "2px");
      await expectCompact(page);
    });
  });
}

test.describe("幅 390px の庭の下のナビの切り替え", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("項目を押して移動した直後は縮まず、その後に自分で下へ送ると縮むこと", async ({ page }) => {
    await openGarden(page);
    await stations(page).nth(1).click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    // constraint: 移動の scroll イベントを受けた後に確かめるため、今の位置へ移して 2 コマ待つ
    await scrollThrough(page, await page.evaluate(() => window.scrollY));
    await expectExpanded(page);
    await scrollThrough(page, (await page.evaluate(() => window.scrollY)) + 20);
    await expectCompact(page);
  });

  test("縮んだ形で項目を押すと、元の形に戻り、押した項目の名前が見えること", async ({ page }) => {
    await openGarden(page);
    await scrollThrough(page, 100);
    await expectCompact(page);
    await stations(page).nth(2).click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
    await expectExpanded(page);
    await expect(stationLabel(page, 2)).toHaveCSS("opacity", "1");
  });

  test("歯車にキーボードのフォーカスが入ると元の形に戻り、下へ送っても縮まないこと", async ({
    page,
  }) => {
    await openGarden(page);
    await scrollThrough(page, 100);
    await expectCompact(page);
    await page.keyboard.press("Shift");
    await gear(page).focus();
    await expectExpanded(page);
    await scrollThrough(page, 200);
    await expectExpanded(page);
  });

  test("表示の設定を開いたまま下へ送った場合、形が変わらず、面を閉じられること", async ({
    page,
  }) => {
    await openGarden(page);
    await gear(page).click();
    const dialog = page.getByTestId("site-settings-dialog");
    await expect(dialog).toBeVisible();
    await scrollThrough(page, 100, 200);
    await expectExpanded(page);
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  for (const { name, y, after } of [
    { name: "先頭まで送って閉じた場合、元の形に戻ること", y: 0, after: expectExpanded },
    { name: "中ほどまで送って閉じた場合、形が変わらないこと", y: 300, after: expectCompact },
  ]) {
    test(`縮んだ形で表示の設定を開き、${name}`, async ({ page }) => {
      await openGarden(page);
      await scrollThrough(page, 100);
      await expectCompact(page);
      await gear(page).click();
      const dialog = page.getByTestId("site-settings-dialog");
      await expect(dialog).toBeVisible();
      await scrollThrough(page, y);
      await expectCompact(page);
      // constraint: Esc はフォーカスが歯車へ戻る処理だけで形が変わりうるので、歯車を押して閉じる
      await gear(page).click();
      await expect(dialog).toBeHidden();
      await scrollThrough(page, y);
      await after(page);
    });
  }

  test("表示の設定を開いている間は歯車にキーボードのフォーカスが入っても形が変わらず、閉じると元の形に戻ること", async ({
    page,
  }) => {
    await openGarden(page);
    await scrollThrough(page, 100);
    await expectCompact(page);
    await gear(page).click();
    const dialog = page.getByTestId("site-settings-dialog");
    await expect(dialog).toBeVisible();
    // constraint: 押した歯車はフォーカスを持ったままなので、面の中へ移してから戻して focusin を起こす
    await page.keyboard.press("Tab");
    await expect(gear(page)).not.toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(gear(page)).toBeFocused();
    await expectCompact(page);
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expectExpanded(page);
  });
});

test.describe("幅 390px で高さ 560px の庭", () => {
  test.use({ viewport: { width: 390, height: 560 } });

  test("縮んだ後、一番下まで送ると元の形に戻ること", async ({ page }) => {
    await openGarden(page);
    await scrollThrough(page, 100);
    await expectCompact(page);
    await scrollThrough(page, 100_000);
    await expectExpanded(page);
  });
});
