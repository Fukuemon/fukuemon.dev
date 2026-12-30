import { expect, test, type Page } from "@playwright/test";

import { stubPlayground, stubPlaygroundReceiver } from "../../fixtures/stub-playground";
import { firstCodeBlock, inkVeil, pageBody } from "../../selectors/color-theme";
import {
  articlesNavLink,
  playgroundNavLink,
  siteHeader,
  siteHeaderNavList,
  siteHeaderThemeButton,
  siteHeaderThemeByName,
  siteHeaderThemeReady,
} from "../../selectors/site-header";
import { htmlElement } from "../../selectors/garden";
import { embedReceivedMessages, playgroundEmbedFrame } from "../../selectors/article-body";
import { presetTheme } from "../../widgets/actions/preset-theme";

const ARTICLE = "/articles/article-elements/playground-node/";

// constraint: 幅 48rem 未満の一覧はヘッダーにリンクが無いので、ヘッダーのリンクは記事のページで見る
const HEADER_PAGE = "/articles/article-elements/body-and-figure/";

/** ライトとダークで値が違うトークンと、スクロールバーとフォームの色を決める指定を読む */
const colors = (page: Page) =>
  htmlElement(page).evaluate((el) => ({
    surface: getComputedStyle(el).getPropertyValue("--app-color-surface").trim(),
    scheme: getComputedStyle(el).colorScheme,
  }));

const sampleLinks = (page: Page) => page.getByTestId(/^playground-list-sample-/);

const themeItem = (page: Page, value: string) => page.getByTestId(`site-header-theme-${value}`);

const openMenu = async (page: Page) => {
  await siteHeaderThemeReady(page).click();
  await expect(themeItem(page, "auto")).toBeVisible();
};

const openEmbed = async (page: Page) => {
  await page.goto(ARTICLE);
  await page.getByTestId("article-detail-playground-open-node-server").click();
  return playgroundEmbedFrame(page);
};

/** 端末の設定だけで開いたときの色を読む */
const deviceColors = async (page: Page, colorScheme: "light" | "dark") => {
  await page.emulateMedia({ colorScheme });
  await page.goto("/articles");
  return colors(page);
};

test.describe("ライトとダークの切り替え", () => {
  test("端末がライトでダークを選んでいる場合、移った先と読み込み直した画面もダークになること", async ({
    page,
  }) => {
    const dark = await deviceColors(page, "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await presetTheme(page, "dark");
    await page.goto("/articles");
    expect(await colors(page)).toStrictEqual({ surface: dark.surface, scheme: "dark" });
    await page.goto("/playground");
    expect(await colors(page)).toStrictEqual({ surface: dark.surface, scheme: "dark" });
    await page.reload();
    expect(await colors(page)).toStrictEqual({ surface: dark.surface, scheme: "dark" });
  });

  test("端末がライトの状態でメニューのダークを選んだ場合、画面がダークになり、一覧のリンクの値も替わること", async ({
    page,
  }) => {
    const dark = await deviceColors(page, "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/playground");
    await openMenu(page);
    await themeItem(page, "dark").click();
    expect(await colors(page)).toStrictEqual({ surface: dark.surface, scheme: "dark" });
    await expect(siteHeaderThemeButton(page)).toHaveAccessibleName("明るさ: ダーク");
    await expect(sampleLinks(page).first()).toHaveAttribute("href", /[?&]theme=dark$/);
    await page.reload();
    await expect(siteHeaderThemeButton(page)).toHaveAccessibleName("明るさ: ダーク");
  });

  test("キーボードだけで操作した場合、値を選べて、今の値が名前と印で分かること", async ({
    page,
  }) => {
    await page.goto("/articles");
    await expect(siteHeaderThemeButton(page)).toHaveAccessibleName("明るさ: 自動");
    await openMenu(page);
    await page.keyboard.press("Escape");
    await expect(siteHeaderThemeButton(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(themeItem(page, "auto")).toBeFocused();
    await expect(themeItem(page, "auto")).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await expect(htmlElement(page)).toHaveAttribute("data-theme", "dark");
    await expect(siteHeaderThemeButton(page)).toBeFocused();
    await expect(siteHeaderThemeButton(page)).toHaveAccessibleName("明るさ: ダーク");
  });

  for (const { width, edge, bar, articles, playground } of [
    { width: 359, edge: "4px", bar: "2px", articles: "4px", playground: "6px" },
    { width: 360, edge: "8px", bar: "4px", articles: "12px", playground: "12px" },
  ]) {
    test(`幅 ${width}px で開いた場合、画面の端の余白が ${edge}、ナビの枠が ${bar}、記事が ${articles}、プレイグラウンドが ${playground} になること`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 700 });
      await page.goto(HEADER_PAGE);
      await expect(siteHeader(page)).toHaveCSS("padding-left", edge);
      await expect(articlesNavLink(page)).toHaveCSS("padding-left", articles);
      await expect(playgroundNavLink(page)).toHaveCSS("padding-left", playground);
      await expect(siteHeaderNavList(page)).toHaveCSS("padding-left", bar);
    });
  }

  for (const width of [320, 359, 360, 390]) {
    test(`幅 ${width}px で開いた場合、ヘッダーの項目が 1 段で画面に収まり、44px 四方以上を押せること`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 700 });
      await page.goto(HEADER_PAGE);
      const items = page.getByTestId(/^site-header-(logo|nav-.+|theme)$/);
      await expect(items).toHaveCount(4);
      const boxes: { x: number; y: number; width: number; height: number; right: number }[] = [];
      for (const item of await items.all()) {
        const box = await item.boundingBox();
        if (box !== null) boxes.push({ ...box, right: box.x + box.width });
      }
      expect(boxes).toHaveLength(4);
      expect(boxes.filter((b) => b.width < 44 || b.height < 44)).toStrictEqual([]);
      expect(boxes.filter((b) => b.x < 0 || b.right > width)).toStrictEqual([]);
      expect(new Set(boxes.map((b) => Math.round(b.y + b.height / 2))).size).toBe(1);
      expect(boxes.every((b, i) => i === 0 || b.x >= (boxes[i - 1]?.right ?? 0))).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    });
  }

  for (const { device, value, deviceName, name } of [
    { device: "dark", value: "light", deviceName: "ダーク", name: "ライト" },
    { device: "light", value: "dark", deviceName: "ライト", name: "ダーク" },
  ] as const) {
    test(`端末が${deviceName}で${name}を選んでいる場合、画面とコードブロックと一覧の背景が${name}になること`, async ({
      page,
    }) => {
      const code = firstCodeBlock(page);
      const veil = inkVeil(page);
      const backgrounds = async () => {
        await page.goto("/articles");
        const list = await veil.evaluate((el) => getComputedStyle(el).backgroundImage);
        await page.goto("/articles/article-elements/body-and-figure/");
        return { list, code: await code.evaluate((el) => getComputedStyle(el).backgroundColor) };
      };
      const chosen = await deviceColors(page, value);
      const chosenBackgrounds = await backgrounds();
      await page.emulateMedia({ colorScheme: device });
      await presetTheme(page, value);
      expect(await backgrounds()).toStrictEqual(chosenBackgrounds);
      expect(await colors(page)).toStrictEqual({ surface: chosen.surface, scheme: value });
    });
  }

  test("自動を選んでいる場合、端末の配色を変えると画面の色も変わること", async ({ page }) => {
    const dark = await deviceColors(page, "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await presetTheme(page, "auto");
    await page.goto("/articles");
    expect((await colors(page)).surface).not.toBe(dark.surface);
    await page.emulateMedia({ colorScheme: "dark" });
    expect((await colors(page)).surface).toBe(dark.surface);
  });

  for (const value of ["light", "dark"] as const) {
    test(`${value} を選んでいる場合、body ができる時点で data-theme が ${value} になっていること`, async ({
      page,
    }) => {
      await presetTheme(page, value);
      await page.addInitScript(() => {
        new MutationObserver((_, observer) => {
          if (!document.body) return;
          observer.disconnect();
          document.body.dataset["themeAtFirstPaint"] = document.documentElement.dataset["theme"];
        }).observe(document, { childList: true, subtree: true });
      });
      await page.goto("/articles");
      await expect(pageBody(page)).toHaveAttribute("data-theme-at-first-paint", value);
    });
  }

  test("保存した値が決めた値のほかの場合、端末の設定の色になること", async ({ page }) => {
    const dark = await deviceColors(page, "dark");
    await presetTheme(page, "sepia");
    await page.goto("/articles");
    expect(await colors(page)).toStrictEqual(dark);
    await expect(htmlElement(page)).not.toHaveAttribute("data-theme");
  });

  test("保存できない端末の場合、例外を出さず、端末の設定の色になること", async ({ page }) => {
    const errors: Error[] = [];
    page.on("pageerror", (error) => errors.push(error));
    const dark = await deviceColors(page, "dark");
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        get: () => {
          throw new DOMException("blocked", "SecurityError");
        },
      });
    });
    await page.goto("/articles");
    expect(await colors(page)).toStrictEqual(dark);
    expect(errors).toStrictEqual([]);
  });

  test("ハイコントラストの設定でダークを選んでいる場合、画面の色は端末の設定のままで、値は保存されたままになること", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light", forcedColors: "active" });
    const background = () => pageBody(page).evaluate((el) => getComputedStyle(el).backgroundColor);
    await page.goto("/articles");
    const device = await background();
    await openMenu(page);
    await themeItem(page, "dark").click();
    await expect(htmlElement(page)).toHaveAttribute("data-theme-setting", "dark");
    await expect(htmlElement(page)).not.toHaveAttribute("data-theme");
    await expect(siteHeaderThemeButton(page)).toHaveAccessibleName("明るさ: ダーク");
    expect(await background()).toBe(device);
    expect(await page.evaluate(() => localStorage.getItem("fd-theme"))).toBe("dark");
    await page.emulateMedia({ forcedColors: "none" });
    await expect(htmlElement(page)).toHaveAttribute("data-theme", "dark");
  });

  test("theme=%64ark の付いた URL で開いた場合、値を保存して URL から除き、選び直した値が読み込み直しても残ること", async ({
    page,
  }) => {
    await page.goto("/articles?theme=%64ark");
    await expect(page).toHaveURL(/\/articles$/);
    await openMenu(page);
    await themeItem(page, "light").click();
    await page.reload();
    await expect(htmlElement(page)).toHaveAttribute("data-theme", "light");
  });

  for (const value of ["light", "dark", "auto"] as const) {
    test(`theme=${value} の付いた URL で開いた場合、値が保存され、引数の無い URL でもその値になること`, async ({
      page,
    }) => {
      await page.goto(`/articles?theme=${value}`);
      await expect(htmlElement(page)).toHaveAttribute("data-theme-setting", value);
      await page.goto("/articles");
      await expect(htmlElement(page)).toHaveAttribute("data-theme-setting", value);
    });
  }

  for (const value of ["light", "dark", "auto"] as const) {
    test(`${value} を選んでいる場合、一覧のリンクと記事の埋め込みの URL に theme=${value} が付くこと`, async ({
      page,
    }) => {
      await stubPlayground(page);
      await presetTheme(page, value);
      await page.goto("/playground");
      await expect(sampleLinks(page).first()).toHaveAttribute(
        "href",
        `https://play.fukuemon.dev/code/?runtimes=node&sample=react-vite&theme=${value}`,
      );
      await expect(await openEmbed(page)).toHaveAttribute(
        "src",
        new RegExp(`^https://play\\.fukuemon\\.dev/code/\\?.+&theme=${value}(#.*)?$`),
      );
    });
  }

  test("記事の埋め込みを開いた後に値を選び直した場合、枠に選んだ値が送られること", async ({
    page,
  }) => {
    await stubPlaygroundReceiver(page);
    await presetTheme(page, "light");
    await openEmbed(page);
    const sent = (theme: string) => JSON.stringify({ type: "set-theme", version: 1, theme });
    const connect = JSON.stringify({ type: "connect", version: 1, controlsPanes: false });
    await expect(embedReceivedMessages(page)).toHaveText([sent("light"), connect]);
    await openMenu(page);
    await themeItem(page, "dark").click();
    await expect(embedReceivedMessages(page)).toHaveText([sent("light"), connect, sent("dark")]);
  });

  test("theme の付いた URL で開いて値を選び直した場合、ほかの引数とハッシュを残して theme を消し、読み込み直しても選んだ値になること", async ({
    page,
  }) => {
    await page.goto("/articles?a=1&theme=dark#top");
    await expect(page).toHaveURL(/\/articles\?a=1#top$/);
    // constraint: 開く前の about:blank と、開いたページの 2 件のままになる
    expect(await page.evaluate(() => history.length)).toBe(2);
    await openMenu(page);
    await themeItem(page, "light").click();
    await page.reload();
    await expect(htmlElement(page)).toHaveAttribute("data-theme", "light");
  });

  test("保存できない端末で theme の付いた URL で開いた場合、URL を残し、読み込み直すと URL の値になること", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        get: () => {
          throw new DOMException("blocked", "SecurityError");
        },
      });
    });
    await page.goto("/articles?theme=dark");
    await expect(page).toHaveURL(/\/articles\?theme=dark$/);
    await openMenu(page);
    await themeItem(page, "light").click();
    await expect(htmlElement(page)).toHaveAttribute("data-theme", "light");
    await page.reload();
    await expect(htmlElement(page)).toHaveAttribute("data-theme", "dark");
  });

  test("URL の値の保存に一度失敗した後に選び直した場合、読み込み直しても選んだ値になること", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const write = Storage.prototype.setItem.bind(localStorage);
      let failed = false;
      Storage.prototype.setItem = (key: string, value: string) => {
        if (!failed) {
          failed = true;
          throw new DOMException("full", "QuotaExceededError");
        }
        write(key, value);
      };
    });
    await page.goto("/articles?theme=dark");
    await openMenu(page);
    await themeItem(page, "light").click();
    await page.reload();
    await expect(htmlElement(page)).toHaveAttribute("data-theme", "light");
  });

  test("theme が決めた値のほかの場合、URL を変えないこと", async ({ page }) => {
    await page.goto("/articles?theme=sepia");
    await expect(page).toHaveURL(/\/articles\?theme=sepia$/);
  });

  test("まだ値を選んでいない場合、一覧のリンクと記事の埋め込みの URL に theme が付かないこと", async ({
    page,
  }) => {
    await stubPlayground(page);
    await page.goto("/playground");
    await expect(sampleLinks(page).first()).toHaveAttribute(
      "href",
      "https://play.fukuemon.dev/code/?runtimes=node&sample=react-vite",
    );
    await expect(await openEmbed(page)).toHaveAttribute("src", /^(?!.*[?&]theme=)/);
  });

  test("ボタンが動き出していない間は、場所を空けて隠し、読み上げとキーボードの対象にせず、出すときにほかの項目を動かさないこと", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    const boxes = async () => {
      const items = page.getByTestId(/^site-header-(logo|nav-.+|theme)$/);
      await expect(items).toHaveCount(4);
      return Promise.all((await items.all()).map((item) => item.boundingBox()));
    };
    await page.route("**/*.js", (route) => route.abort());
    await page.goto(HEADER_PAGE);
    await expect(siteHeaderThemeButton(page)).toBeHidden();
    await expect(siteHeaderThemeByName(page)).toHaveCount(0);
    await siteHeaderThemeButton(page).evaluate((el) => el.focus());
    await expect(siteHeaderThemeButton(page)).not.toBeFocused();
    const pending = await boxes();

    await page.unroute("**/*.js");
    await page.reload();
    await expect(siteHeaderThemeReady(page)).toBeVisible();
    expect(await boxes()).toStrictEqual(pending);
  });

  test.describe("JavaScript が無効", () => {
    test.use({ javaScriptEnabled: false });

    test("ボタンが表示されず、端末の設定の色になること", async ({ page }) => {
      await page.emulateMedia({ colorScheme: "dark" });
      await page.goto("/articles");
      await expect(siteHeaderThemeButton(page)).toBeHidden();
      await expect(htmlElement(page)).not.toHaveAttribute("data-theme");
      await expect(htmlElement(page)).toHaveCSS("color-scheme", "dark");
    });
  });
});
