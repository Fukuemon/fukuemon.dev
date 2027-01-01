import { expect, type FrameLocator, type Locator, type Page, test } from "@playwright/test";

import { fakeRuntimeBackend } from "../../fixtures/code-page";
import { openProjectFrame } from "../../fixtures/connected";
import { closeKeyboard, openKeyboard } from "../../fixtures/keyboard";
import {
  editorActiveLine,
  editorActiveLineNumber,
  editorContent,
  editorCursor,
  editorSelectedMatch,
  editorLine,
  editorScroller,
  sqlContent,
  sqlScroller,
} from "../../selectors/code-page";
import { openCode } from "./steps";

/** 幅 390px の画面にも、PC の記事の枠にも収まらない長さの行 */
const LONG = `// wrap-target ${"word ".repeat(60)}tail`;

async function typeLongLine(page: Page, scope: Page | FrameLocator) {
  await editorContent(scope).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type(LONG);
}

const overflow = (scope: Page | FrameLocator) =>
  editorScroller(scope).evaluate((element) => element.scrollWidth - element.clientWidth);

const lineHeight = async (scope: Page | FrameLocator) =>
  (await editorLine(scope, "wrap-target").boundingBox())?.height ?? 0;

test.describe("指で操作する幅 390px の画面", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true });

  test("長い行を折り返し、末尾に書いてキーボードを閉じても行の始めが見えること", async ({
    page,
  }) => {
    await openCode(page);
    await editorContent(page).click();
    await openKeyboard(page, 300);
    await typeLongLine(page, page);
    await closeKeyboard(page);
    await editorContent(page).blur();
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    expect(await lineHeight(page)).toBeGreaterThan(40);
    await expect(editorScroller(page)).toHaveJSProperty("scrollLeft", 0);
  });

  test("折り返した行で、上の矢印が段を移り、行番号と検索の結果が合うこと", async ({ page }) => {
    await openCode(page);
    await typeLongLine(page, page);
    const box = async (target: Locator) => {
      const found = await target.boundingBox();
      if (!found) throw new Error("要素が出ていない");
      return found;
    };
    const end = await box(editorCursor(page));
    await page.keyboard.press("ArrowUp");
    await expect(editorActiveLine(page)).toContainText("wrap-target");
    await expect.poll(async () => (await box(editorCursor(page))).y).toBeLessThan(end.y);
    const line = await box(editorActiveLine(page));
    const number = await box(editorActiveLineNumber(page));
    expect(Math.abs(number.y - line.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(number.height - line.height)).toBeLessThanOrEqual(1);
    await page.keyboard.press("ControlOrMeta+Home");
    await page.keyboard.press("ControlOrMeta+f");
    await page.keyboard.type("tail");
    await page.keyboard.press("Enter");
    const scroller = await box(editorScroller(page));
    await expect(async () => {
      const match = await box(editorSelectedMatch(page));
      expect(match.x).toBeGreaterThanOrEqual(scroller.x);
      expect(match.x + match.width).toBeLessThanOrEqual(scroller.x + scroller.width);
      expect(match.y + match.height).toBeLessThanOrEqual(scroller.y + scroller.height);
    }).toPass();
  });

  test("SQL の入力欄も折り返すこと", async ({ page }) => {
    await openCode(page, "?runtimes=sql");
    await sqlContent(page).click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type(`SELECT ${"1, ".repeat(60)}1;`);
    await expect
      .poll(() =>
        sqlScroller(page).evaluate((element) => element.scrollWidth - element.clientWidth),
      )
      .toBeLessThanOrEqual(1);
  });
});

test.describe("マウスで操作する窓を幅 390px に狭めた画面", () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test("長い行を折り返さず、横に送ること", async ({ page }) => {
    await openCode(page);
    await typeLongLine(page, page);
    expect(await overflow(page)).toBeGreaterThan(100);
    expect(await lineHeight(page)).toBeLessThan(40);
  });
});

test.describe("PC の記事の枠（幅 666px）", () => {
  test.use({ viewport: { width: 666, height: 800 } });

  test("長い行を折り返さず、横に送ること", async ({ page, baseURL }) => {
    await fakeRuntimeBackend(page);
    const { frame, send } = await openProjectFrame(page, baseURL ?? "", "node");
    await expect(editorContent(frame)).toBeVisible();
    await send({ type: "connect", version: 1, controlsPanes: true });
    await typeLongLine(page, frame);
    expect(await overflow(frame)).toBeGreaterThan(100);
    expect(await lineHeight(frame)).toBeLessThan(40);
  });
});
