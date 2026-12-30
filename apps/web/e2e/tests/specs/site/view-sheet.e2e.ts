import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import {
  bottomArticlesLink,
  bottomBar,
  bottomPlaygroundLink,
  viewButton,
  viewButtonByName,
  viewSheet,
  viewSheetClose,
  viewSheetHandle,
  viewSheetMotion,
  viewSheetOperations,
  viewSheetTheme,
} from "../../selectors/bottom-bar";
import { htmlElement } from "../../selectors/garden";
import {
  articlesNavLink,
  playgroundNavLink,
  siteHeaderLogo,
  siteHeaderThemeButton,
} from "../../selectors/site-header";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { presetTheme } from "../../widgets/actions/preset-theme";
import { seenBefore } from "../../widgets/actions/seen-before";

const ARTICLE = "/articles/article-elements/body-and-figure";
const BAR_PAGES = ["/articles", "/playground", "/series/article-elements", "/not-found-check-path"];

const openSheet = async (page: Page) => {
  await viewButton(page).click();
  await expect(viewSheet(page)).toBeVisible();
  await viewSheet(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
};

/** 「プレイグラウンド」から「記事」へ移り、戻る先のある状態で面を開く。 */
const openSheetWithHistory = async (page: Page) => {
  await page.goto("/playground");
  await bottomArticlesLink(page).click();
  await expect(page).toHaveURL(/\/articles\/?$/);
  await openSheet(page);
};

/** 面を閉じた後の履歴の戻しが反映されるまで待つ。 */
const sheetEntryRemoved = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => JSON.stringify(history.state ?? {})))
    .not.toContain("fdSheet");

const sheetTop = async (page: Page) => (await viewSheet(page).boundingBox())?.y ?? 0;

/**
 * 面の上端を指で下へ引く。離す速さがテストの実行の速さに左右されないように、指の動きの時刻を指定する。
 */
const pullSheet = async (page: Page, distance: number) => {
  const session = await page.context().newCDPSession(page);
  const box = await viewSheetHandle(page).boundingBox();
  const x = (box?.x ?? 0) + 100;
  const y = (box?.y ?? 0) + 30;
  const start = Date.now() / 1000;
  const touch = (type: "touchStart" | "touchMove", dy: number, at: number) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: [{ x, y: y + dy }],
      timestamp: start + at,
    });
  await touch("touchStart", 0, 0);
  await touch("touchMove", distance / 2, 0.5);
  await touch("touchMove", distance, 1);
  return () =>
    session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
      timestamp: start + 1.5,
    });
};

test.describe("下のバーの「表示」", () => {
  test.describe("幅 390px", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test("「表示」を押した場合、下から面が出て、明るさとアニメーションの今の値だけが示されること", async ({
      page,
    }) => {
      await presetTheme(page, "light");
      await presetSettings(page, { motion: "on" });
      await page.goto("/articles");
      await openSheet(page);

      const box = await viewSheet(page).boundingBox();
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeCloseTo(844, 0);
      await expect(viewSheetTheme(page, "light")).toHaveAttribute("aria-pressed", "true");
      await expect(viewSheetTheme(page, "auto")).toHaveAttribute("aria-pressed", "false");
      await expect(viewSheetTheme(page, "dark")).toHaveAttribute("aria-pressed", "false");
      await expect(viewSheetMotion(page)).toHaveAttribute("aria-checked", "true");
      await expect(viewSheetOperations(page)).toHaveCount(4);
      await expect(viewSheet(page)).not.toContainText(/3D|季節|時間帯/);
    });

    test("「ダーク」を選んだ場合、面を開いたまますぐ暗くなり、別のページでもダークのままであること", async ({
      page,
    }) => {
      await page.goto("/articles");
      await openSheet(page);
      await viewSheetTheme(page, "dark").click();

      await expect(htmlElement(page)).toHaveAttribute("data-theme", "dark");
      await expect(viewSheet(page)).toBeVisible();
      await expect(viewSheetTheme(page, "dark")).toHaveAttribute("aria-pressed", "true");

      await page.goto("/playground");
      await expect(htmlElement(page)).toHaveAttribute("data-theme", "dark");
      await openSheet(page);
      await expect(viewSheetTheme(page, "dark")).toHaveAttribute("aria-pressed", "true");
      await viewSheetTheme(page, "auto").click();
      await expect(htmlElement(page)).not.toHaveAttribute("data-theme");
    });

    test("アニメーションをオフにした場合、面を開いたまま動きが止まり、トップの「表示の設定」もオフであること", async ({
      page,
    }) => {
      await seenBefore(page);
      await page.goto("/articles");
      await openSheet(page);
      await viewSheetMotion(page).click();

      await expect(htmlElement(page)).toHaveAttribute("data-motion", "off");
      await expect(viewSheet(page)).toBeVisible();
      await expect(viewSheetMotion(page)).toHaveAttribute("aria-checked", "false");

      await page.goto("/");
      await page.getByTestId("top-garden-settings-open").click();
      await expect(page.getByTestId("site-settings-dialog-motion")).toHaveAttribute(
        "aria-checked",
        "false",
      );
    });

    test("Esc を押した場合、面が閉じ、フォーカスが「表示」に戻ること", async ({ page }) => {
      await page.goto("/articles");
      await openSheet(page);
      await page.keyboard.press("Escape");
      await expect(viewSheet(page)).toBeHidden();
      await expect(viewButton(page)).toBeFocused();
    });

    test("「閉じる」か面の外を押した場合、面が閉じ、フォーカスが「表示」に戻ること", async ({
      page,
    }) => {
      await page.goto("/articles");
      await openSheet(page);
      await viewSheetClose(page).click();
      await expect(viewSheet(page)).toBeHidden();
      await expect(viewButton(page)).toBeFocused();

      await openSheet(page);
      await page.mouse.click(20, 20);
      await expect(viewSheet(page)).toBeHidden();
      await expect(viewButton(page)).toBeFocused();
      await expect(page).toHaveURL(/\/articles\/?$/);
    });

    test("Tab と Shift+Tab を押し続けた場合、フォーカスが面の中に留まること", async ({ page }) => {
      await page.goto("/articles");
      await openSheet(page);
      for (const key of ["Tab", "Shift+Tab"]) {
        for (let i = 0; i < 8; i += 1) {
          await page.keyboard.press(key);
          expect(await viewSheet(page).evaluate((el) => el.contains(document.activeElement))).toBe(
            true,
          );
        }
      }
    });

    test("面の上端を引き下げて離した場合、面が指に付いて下がり、閉じること", async ({ page }) => {
      await page.goto("/articles");
      await openSheet(page);
      const before = await sheetTop(page);
      const release = await pullSheet(page, 160);
      await expect.poll(() => sheetTop(page)).toBeCloseTo(before + 160, 0);
      await release();
      await expect(viewSheet(page)).toBeHidden();
      await expect(viewButton(page)).toBeFocused();
    });

    test("面の上端を少しだけ引いて離した場合、面が元の位置に戻ること", async ({ page }) => {
      await page.goto("/articles");
      await openSheet(page);
      const before = await sheetTop(page);
      const release = await pullSheet(page, 30);
      await expect.poll(() => sheetTop(page)).toBeCloseTo(before + 30, 0);
      await release();
      await expect.poll(() => sheetTop(page)).toBeCloseTo(before, 0);
      await expect(viewSheet(page)).toBeVisible();
    });

    test("端末の「戻る」を押した場合、面が閉じて同じ画面に残り、もう一度で前のページへ戻ること", async ({
      page,
    }) => {
      await openSheetWithHistory(page);
      await page.goBack();
      await expect(viewSheet(page)).toBeHidden();
      await expect(page).toHaveURL(/\/articles\/?$/);
      await page.goBack();
      await expect(page).toHaveURL(/\/playground\/?$/);
    });

    test("面を開いたまま読み込み直した場合、面は閉じたままで読んでいた位置が変わらず、「戻る」1 回で前のページへ戻ること", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 500 });
      await openSheetWithHistory(page);
      await viewSheetClose(page).click();
      await sheetEntryRemoved(page);
      await page.evaluate(() => scrollTo(0, 200));
      await openSheet(page);

      await page.reload();
      await sheetEntryRemoved(page);
      await expect(viewSheet(page)).toBeHidden();
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(200);
      await page.goBack();
      await expect(page).toHaveURL(/\/playground\/?$/);
    });

    test("面を「戻る」で閉じて「進む」を押した場合、面は閉じたままで、「戻る」1 回で前のページへ戻ること", async ({
      page,
    }) => {
      await openSheetWithHistory(page);
      await page.goBack();
      await expect(viewSheet(page)).toBeHidden();

      await page.goForward();
      await sheetEntryRemoved(page);
      await expect(viewSheet(page)).toBeHidden();
      await expect(page).toHaveURL(/\/articles\/?$/);
      await page.goBack();
      await expect(page).toHaveURL(/\/playground\/?$/);
    });

    test("閉じてすぐ「表示」を押した場合、面が開いたままで、「戻る」1 回で面だけが閉じること", async ({
      page,
    }) => {
      await openSheetWithHistory(page);
      const close = await viewSheetClose(page).elementHandle();
      const open = await viewButton(page).elementHandle();
      await viewSheet(page).evaluate(
        (dialog, buttons) =>
          new Promise<void>((resolve) => {
            const press = (el: Element | null) => {
              if (el instanceof HTMLElement) el.click();
            };
            // constraint: 面の聞き手の後に呼ばれるように、ここで足す
            dialog.addEventListener("close", () => press(buttons.open), {
              once: true,
            });
            addEventListener("popstate", () => resolve(), { once: true });
            press(buttons.close);
          }),
        { close, open },
      );

      await expect(viewSheet(page)).toBeVisible();
      expect(await page.evaluate(() => JSON.stringify(history.state ?? {}))).toContain("fdSheet");

      await page.goBack();
      await expect(viewSheet(page)).toBeHidden();
      await expect(page).toHaveURL(/\/articles\/?$/);
      await page.goBack();
      await expect(page).toHaveURL(/\/playground\/?$/);
    });

    for (const { name, close } of [
      { name: "「閉じる」", close: (page: Page) => viewSheetClose(page).click() },
      { name: "面の外", close: (page: Page) => page.mouse.click(20, 20) },
      { name: "Esc", close: (page: Page) => page.keyboard.press("Escape") },
      { name: "引き下げ", close: async (page: Page) => (await pullSheet(page, 160))() },
    ]) {
      test(`${name}で閉じた後に「戻る」を 1 回押した場合、前のページへ戻ること`, async ({
        page,
      }) => {
        await openSheetWithHistory(page);
        await close(page);
        await expect(viewSheet(page)).toBeHidden();
        await sheetEntryRemoved(page);
        await page.goBack();
        await expect(page).toHaveURL(/\/playground\/?$/);
      });
    }

    test("面を開いたまま幅を 768px に広げた場合、面が閉じ、下のバーも出ないこと", async ({
      page,
    }) => {
      await openSheetWithHistory(page);
      await page.setViewportSize({ width: 768, height: 844 });
      await expect(viewSheet(page)).toBeHidden();
      await expect(bottomBar(page)).toBeHidden();
      await sheetEntryRemoved(page);
      await page.goBack();
      await expect(page).toHaveURL(/\/playground\/?$/);
    });

    for (const path of BAR_PAGES) {
      test(`${path} を開いた場合、ヘッダーはロゴだけで、「表示」から面が出ること`, async ({
        page,
      }) => {
        await page.goto(path);
        await expect(siteHeaderLogo(page)).toBeVisible();
        await expect(articlesNavLink(page)).toBeHidden();
        await expect(playgroundNavLink(page)).toBeHidden();
        await expect(siteHeaderThemeButton(page)).toBeHidden();
        await openSheet(page);
      });

      for (const colorScheme of ["light", "dark"] as const) {
        test(`${path} で面を ${colorScheme} で開いた場合、axe の違反が 0 件であること`, async ({
          page,
        }) => {
          await presetTheme(page, colorScheme);
          await page.goto(path);
          await openSheet(page);
          expect((await new AxeBuilder({ page }).analyze()).violations).toStrictEqual([]);
        });
      }
    }

    test("記事のページを開いた場合、ヘッダーに移動と明るさのボタンが出ること", async ({ page }) => {
      await page.goto(ARTICLE);
      await expect(articlesNavLink(page)).toBeVisible();
      await expect(playgroundNavLink(page)).toBeVisible();
      await expect(siteHeaderThemeButton(page)).toBeVisible();
    });

    for (const { name, motion, reducedMotion, still } of [
      { name: "OS の動きを減らす設定", motion: undefined, reducedMotion: "reduce", still: true },
      { name: "アニメーションがオフ", motion: "off", reducedMotion: "no-preference", still: true },
      { name: "アニメーションがオン", motion: "on", reducedMotion: "no-preference", still: false },
    ] as const) {
      test(`${name}で面を開いた場合、面が${still ? "動かずに" : "動いて"}出ること`, async ({
        page,
      }) => {
        await page.emulateMedia({ reducedMotion });
        if (motion) await presetSettings(page, { motion });
        await page.goto("/articles");
        await viewButton(page).click();
        await expect(viewSheet(page)).toHaveCSS(
          "transition-duration",
          still ? "1e-05s" : "0.32s, 0.32s, 0.32s",
        );
      });
    }

    test("読み込み中で押せない間は、場所を空けて隠し、ほかの項目の位置が変わらないこと", async ({
      page,
    }) => {
      const positions = async () => [
        await bottomArticlesLink(page).boundingBox(),
        await bottomPlaygroundLink(page).boundingBox(),
      ];
      await page.goto("/articles");
      await expect(viewButton(page)).toBeVisible();
      const loaded = await positions();

      await page.route("**/articles", async (route) => {
        const response = await route.fetch();
        const body = (await response.text()).replaceAll(
          /<script type="module"[^>]*>[\s\S]*?<\/script>/g,
          "",
        );
        await route.fulfill({ response, body });
      });
      await page.reload();
      await expect(viewButton(page)).toBeHidden();
      await expect(viewButtonByName(page)).toHaveCount(0);
      await viewButton(page).evaluate((el) => el.focus());
      await expect(viewButton(page)).not.toBeFocused();
      expect(await viewButton(page).boundingBox()).not.toBeNull();
      expect(await positions()).toStrictEqual(loaded);
    });
  });

  test.describe("JavaScript が無効なとき", () => {
    test.use({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });

    test("「表示」が出ず、場所も空けないこと", async ({ page }) => {
      await page.goto("/articles");
      await expect(bottomArticlesLink(page)).toBeVisible();
      await expect(viewButton(page)).toBeHidden();
      expect(await viewButton(page).boundingBox()).toBeNull();
    });
  });
});
