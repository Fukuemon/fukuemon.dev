import { expect, test, type Page } from "@playwright/test";

import { present } from "../../fixtures/present";
import {
  bottomArticlesLink,
  bottomBar,
  bottomBarIcon,
  bottomBarLabel,
  bottomBarLinks,
  bottomPlaygroundLink,
} from "../../selectors/bottom-bar";
import { htmlElement } from "../../selectors/garden";
import { siteHeader } from "../../selectors/site-header";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { scrollThrough } from "../../widgets/actions/scroll-to";

const LISTS = ["/articles", "/playground"];

/** バーの面（ガラスのカプセル）の寸法と、項目の寸法と、文字の見え方 */
const barShape = (page: Page) =>
  bottomBar(page).evaluate((nav) => {
    const size = (el: Element) => {
      const box = el.getBoundingClientRect();
      return [Math.round(box.width), Math.round(box.height)];
    };
    const links = [...nav.querySelectorAll("a")];
    return {
      bar: size(nav.firstElementChild ?? nav),
      items: links.map(size),
      labels: links.map((a) => getComputedStyle(a.querySelector("span") ?? a).opacity),
    };
  });

const compactShape = {
  bar: [136, 48],
  items: [
    [64, 44],
    [64, 44],
  ],
  labels: ["0", "0"],
};

const expectCompact = (page: Page) => expect.poll(() => barShape(page)).toStrictEqual(compactShape);

const expectExpanded = async (page: Page) => {
  await expect(htmlElement(page)).not.toHaveAttribute("data-bar-compact");
  await expect.poll(async () => (await barShape(page)).bar[1]).toBe(58);
};

for (const width of [320, 390]) {
  test.describe(`幅 ${width}px の一覧の下のバー`, () => {
    test.use({ viewport: { width, height: 560 } });

    for (const path of LISTS) {
      test(`${path} で下へ送るとアイコンだけになり、ヘッダーが隠れ、上へ送ると両方が戻ること`, async ({
        page,
      }) => {
        await page.goto(path);
        const before = await barShape(page);
        expect(before.items.filter(([w = 0, h = 0]) => w < 44 || h < 44)).toStrictEqual([]);
        await scrollThrough(page, 100);
        await expectCompact(page);
        await expect(siteHeader(page)).toHaveAttribute("data-hidden", "true");
        await expect(bottomArticlesLink(page)).toHaveAccessibleName("記事");
        await expect(bottomPlaygroundLink(page)).toHaveAccessibleName("プレイグラウンド");
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          ),
        ).toBe(true);
        await scrollThrough(page, 90);
        await expectExpanded(page);
        await expect(siteHeader(page)).not.toHaveAttribute("data-hidden", "true");
      });
    }
  });
}

test.describe("幅 390px の一覧の下のバーの切り替え", () => {
  // constraint: 上下に往復できるだけの送り代が要るので、画面を低くする
  test.use({ viewport: { width: 390, height: 360 } });

  test("8px 未満の往復では、バーの形もヘッダーの表示も切り替わらないこと", async ({ page }) => {
    await page.goto("/articles");
    await scrollThrough(page, 200, 193, 200, 193, 200);
    await expect(htmlElement(page)).toHaveAttribute("data-bar-compact", "");
    await expect(siteHeader(page)).toHaveAttribute("data-hidden", "true");
    await scrollThrough(page, 150, 157, 150, 157);
    await expect(htmlElement(page)).not.toHaveAttribute("data-bar-compact");
    await expect(siteHeader(page)).not.toHaveAttribute("data-hidden", "true");
  });

  test("先頭へ戻したときと一番下まで送ったときは、元の形になること", async ({ page }) => {
    await page.goto("/articles");
    await scrollThrough(page, 100);
    await expectCompact(page);
    await scrollThrough(page, 100_000);
    await expectExpanded(page);
    await scrollThrough(page, 100);
    await scrollThrough(page, 200);
    await expectCompact(page);
    await scrollThrough(page, 0);
    await expectExpanded(page);
  });

  test("キーボードのフォーカスがバーに入ると元の形に戻り、ある間は下へ送っても縮まないこと", async ({
    page,
  }) => {
    await page.goto("/articles");
    await scrollThrough(page, 100);
    await expectCompact(page);
    // constraint: プログラムで移したフォーカスは、直前の操作がキーならば :focus-visible になる
    await page.keyboard.press("Shift");
    await bottomArticlesLink(page).focus();
    await expectExpanded(page);
    await scrollThrough(page, 200);
    await expectExpanded(page);
  });

  test("縮んだ形でも、今いる項目が背景の色で分かり、強制カラーでは枠とアイコンが残ること", async ({
    page,
  }) => {
    await page.goto("/articles");
    await scrollThrough(page, 100);
    await expectCompact(page);
    await expect(bottomArticlesLink(page)).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(bottomPlaygroundLink(page)).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await page.emulateMedia({ forcedColors: "active" });
    await expect(bottomArticlesLink(page)).toHaveCSS("border-top-width", "2px");
    await expect(bottomBarIcon(bottomArticlesLink(page))).toBeVisible();
    await expectCompact(page);
  });

  test(":popover-open を解釈できないブラウザでも、下へ送るとヘッダーが隠れること", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const original = Document.prototype.querySelector;
      Document.prototype.querySelector = function (this: Document, selector: string) {
        if (selector.includes(":popover-open")) throw new DOMException(selector, "SyntaxError");
        return original.call(this, selector);
      };
    });
    await page.goto("/articles");
    await scrollThrough(page, 100);
    await expect(siteHeader(page)).toHaveAttribute("data-hidden", "true");
  });

  for (const { name, motion } of [
    { name: "動きを減らす設定", motion: undefined },
    { name: "アニメーションをオフ", motion: "off" },
  ] as const) {
    test(`${name}の場合、途中の動きなしで縮むこと`, async ({ page }) => {
      if (motion) await presetSettings(page, { motion });
      else await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/articles");
      const item = present((await bottomBarLinks(page).all())[0]);
      await expect(bottomBarLabel(item)).toHaveCSS("transition-duration", "1e-05s");
      await scrollThrough(page, 100);
      await expectCompact(page);
    });
  }
});

test.describe("幅 320px の一覧を開いた直後", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  for (const attempt of [1, 2, 3, 4, 5]) {
    test(`下へ送ると縮むこと（${attempt} 回目）`, async ({ page }) => {
      await page.goto("/articles");
      await scrollThrough(page, 100);
      await expect(htmlElement(page)).toHaveAttribute("data-bar-compact", "");
    });
  }
});

test.describe("JavaScript が無効なとき", () => {
  test.use({ viewport: { width: 390, height: 560 }, javaScriptEnabled: false });

  test("下へ送っても元の形のままで、バーのリンクで移れること", async ({ page }) => {
    await page.goto("/articles");
    await page.mouse.wheel(0, 200);
    await expect.poll(async () => (await barShape(page)).bar[1]).toBe(58);
    await bottomPlaygroundLink(page).click();
    await expect(page).toHaveURL(/\/playground\/?$/);
  });
});
