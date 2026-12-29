import { expect, type Locator, type Page, test } from "@playwright/test";

import { fakeCommandOutput, fakeRuntimeBackend } from "../../fixtures/code-page";
import { openArticleFrame, openEmbeddedPage } from "../../fixtures/embedded";
import { breakPreferences } from "../../fixtures/storage";
import {
  editorContent,
  editorSurface,
  logTab,
  logText,
  rootElement,
  terminalRows,
  terminalSurface,
  terminalTab,
} from "../../selectors/code-page";

/** ログに ANSI の緑で出す文字。 */
const GREEN_TEXT = "ready";

const background = (target: Locator) =>
  target.evaluate((element) => getComputedStyle(element).backgroundColor);

const textColor = (target: Locator) =>
  target.evaluate((element) => getComputedStyle(element).color);

const savedChoice = (page: Page) => page.evaluate(() => localStorage.getItem("fd-theme"));

/** エディタとターミナルの面の色と、ログと端末の文字の色。 */
const surfaces = async (page: Page) => {
  await expect(editorContent(page)).toBeVisible();
  await logTab(page).click();
  await expect(logText(page, GREEN_TEXT)).toBeVisible();
  const logGreen = await textColor(logText(page, GREEN_TEXT));
  await terminalTab(page).click();
  await expect(terminalSurface(page)).toBeVisible();
  return {
    editor: await background(editorSurface(page)),
    terminal: await background(terminalSurface(page)),
    terminalText: await textColor(terminalRows(page)),
    logGreen,
  };
};

test.beforeEach(async ({ page }) => {
  await fakeRuntimeBackend(page);
  await page.emulateMedia({ colorScheme: "light" });
});

test("URL の theme の色で表示し、theme だけを URL から除き、読み込み直しても保つ", async ({
  page,
}) => {
  await fakeCommandOutput(page, `\u001B[32m${GREEN_TEXT}\u001B[0m\r\n`);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/code/");
  const osDark = await surfaces(page);
  await page.emulateMedia({ colorScheme: "light" });
  await page.reload();
  const osLight = await surfaces(page);
  expect(osDark.editor).not.toBe(osLight.editor);
  expect(osDark.terminal).not.toBe(osLight.terminal);
  expect(osDark.terminalText).not.toBe(osLight.terminalText);
  expect(osDark.logGreen).not.toBe(osLight.logGreen);
  const length = await page.evaluate(() => history.length);

  await page.goto("/code/?sample=missing-keeps&theme=dark#part");

  await expect(rootElement(page)).toHaveAttribute("data-theme", "dark");
  await expect(page).toHaveURL(/\/code\/\?sample=missing-keeps#part$/);
  expect(await page.evaluate(() => history.length)).toBe(length + 1);
  await page.goto("/code/?theme=dark");
  expect(await surfaces(page)).toStrictEqual(osDark);
  await page.reload();
  expect(await surfaces(page)).toStrictEqual(osDark);
});

test("保存した値と違う theme の URL では、URL の値を使い、保存し直す", async ({ page }) => {
  await page.goto("/code/?theme=light");
  expect(await savedChoice(page)).toBe("light");
  await page.goto("/code/?theme=dark");

  await expect(rootElement(page)).toHaveAttribute("data-theme", "dark");
  expect(await savedChoice(page)).toBe("dark");
});

test("保存できない端末では、URL を変えず、読み込み直しても URL の値の色を保つ", async ({
  page,
}) => {
  await breakPreferences(page);
  await page.goto("/code/?theme=dark");
  await page.reload();

  await expect(rootElement(page)).toHaveAttribute("data-theme", "dark");
  await expect(page).toHaveURL(/\/code\/\?theme=dark$/);
});

test("ハイコントラストの設定では、値を保存し、画面の色は端末の設定のままにする", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/code/?theme=dark");

  await expect(rootElement(page)).toHaveAttribute("data-theme-setting", "dark");
  await expect(rootElement(page)).not.toHaveAttribute("data-theme");
  expect(await savedChoice(page)).toBe("dark");
});

test("値が無いときは、html に属性を付けず、保存もしない", async ({ page }) => {
  await page.goto("/code/");
  await expect(editorContent(page)).toBeVisible();

  await expect(rootElement(page)).not.toHaveAttribute("data-theme");
  await expect(rootElement(page)).not.toHaveAttribute("data-theme-setting");
  expect(await savedChoice(page)).toBeNull();
});

test("画面のスクリプトより先に、ライセンスの画面にも値を当てる", async ({ page }) => {
  await page.route("**/src/app/licenses-main.tsx*", (route) => route.abort());
  await page.goto("/licenses/?theme=dark");

  await expect(rootElement(page)).toHaveAttribute("data-theme", "dark");
});

test("記事の枠は、URL の theme の値を使う", async ({ page }) => {
  const frame = await openEmbeddedPage(page, "/code/?theme=dark");

  await expect(rootElement(frame)).toHaveAttribute("data-theme", "dark");
});

test("記事の枠は、記事のサイトから届いた値に替えて保存する", async ({ page, baseURL }) => {
  const { frame, send } = await openArticleFrame(page, `${baseURL}/code/?theme=light`);
  await expect(editorContent(frame)).toBeVisible();

  await send({ type: "set-theme", version: 1, theme: "dark" });

  await expect(rootElement(frame)).toHaveAttribute("data-theme", "dark");
  await expect(rootElement(frame)).toHaveAttribute("data-theme-setting", "dark");
});

test("記事の枠は、記事のサイトでない origin の親から届いた値を捨てる", async ({ page }) => {
  const frame = await openEmbeddedPage(page, "/code/?theme=light");
  await expect(editorContent(frame)).toBeVisible();

  // constraint: 親と枠が同じ origin なので、枠の受け口より後に登録した受け口で、届いたことを待てる
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const target = document.querySelector("iframe")?.contentWindow;
        target?.addEventListener("message", () => resolve(), { once: true });
        target?.postMessage({ type: "set-theme", version: 1, theme: "dark" }, "*");
      }),
  );

  await expect(rootElement(frame)).toHaveAttribute("data-theme", "light");
});
