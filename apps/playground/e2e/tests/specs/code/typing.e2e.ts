import { expect, type Locator, type Page, test } from "@playwright/test";

import { fakeRuntimeBackend } from "../../fixtures/code-page";
import { closeKeyboard, openKeyboard } from "../../fixtures/keyboard";
import { editorActiveLine, editorContent, paneTabs } from "../../selectors/code-page";

/** 足す行の数。低くした画面に収まらない長さにする */
const ADDED_LINES = 40;

const toolbarMenu = (page: Page) => page.getByTestId("playground-code-menu");
const fileTabs = (page: Page) => page.getByTestId("playground-code-file-tabs");

const bottomOf = async (target: Locator) => {
  const box = await target.boundingBox();
  if (!box) throw new Error("要素が出ていない");
  return box.y + box.height;
};

async function typeAtEnd(page: Page) {
  await fakeRuntimeBackend(page);
  await page.goto("/code/");
  await editorContent(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  for (let line = 0; line < ADDED_LINES; line += 1) await page.keyboard.press("Enter");
}

test.describe("入力中の単独の画面（390×664）", () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test("教材名の帯とペインのタブが隠れ、カーソルの行が見え、閉じると戻ること", async ({ page }) => {
    await typeAtEnd(page);
    await expect(paneTabs(page)).toBeVisible();
    await openKeyboard(page, 300);
    await expect(toolbarMenu(page)).toBeHidden();
    await expect(paneTabs(page)).toBeHidden();
    await expect(fileTabs(page)).toBeVisible();
    await expect.poll(() => bottomOf(editorActiveLine(page))).toBeLessThanOrEqual(365);
    await closeKeyboard(page);
    await expect(toolbarMenu(page)).toBeVisible();
    await expect(paneTabs(page)).toBeVisible();
  });
});

test.describe("入力中の単独の画面（844×390）", () => {
  test.use({ viewport: { width: 844, height: 390 } });

  test("ファイルのタブと左のタブも隠れ、カーソルの行が見えること", async ({ page }) => {
    await typeAtEnd(page);
    await openKeyboard(page, 180);
    await expect(toolbarMenu(page)).toBeHidden();
    await expect(paneTabs(page)).toBeHidden();
    await expect(fileTabs(page)).toBeHidden();
    await expect.poll(() => bottomOf(editorActiveLine(page))).toBeLessThanOrEqual(211);
  });
});
