import { expect, type Page, test } from "@playwright/test";

import { fakeRuntimeBackend } from "../../fixtures/code-page";
import { closeKeyboard, expectLineInView, openKeyboard } from "../../fixtures/keyboard";
import {
  editorActiveLine,
  editorContent,
  editorSurface,
  firstFileTab,
  paneTabs,
  treeItem,
} from "../../selectors/code-page";

/** 足す行の数。低くした画面に収まらない長さにする */
const ADDED_LINES = 40;

const toolbarMenu = (page: Page) => page.getByTestId("playground-code-menu");
const fileTabs = (page: Page) => page.getByTestId("playground-code-file-tabs");

/** カーソルの行が、エディタと、top から bottom までの見えている領域に収まる */
const expectCursorVisible = (page: Page, range: { top: number; bottom: number }) =>
  expectLineInView(editorActiveLine(page), editorSurface(page), range);

async function openCode(page: Page) {
  await fakeRuntimeBackend(page);
  await page.goto("/code/");
}

async function typeAtEnd(page: Page) {
  await editorContent(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  for (let line = 0; line < ADDED_LINES; line += 1) await page.keyboard.press("Enter");
}

test.describe("入力中の単独の画面（390×664）", () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test("教材名の帯とペインのタブが隠れ、カーソルの行が見え、閉じると戻ること", async ({ page }) => {
    await openCode(page);
    await typeAtEnd(page);
    await expect(paneTabs(page)).toBeVisible();
    await openKeyboard(page, 300);
    await expect(toolbarMenu(page)).toBeHidden();
    await expect(paneTabs(page)).toBeHidden();
    await expect(fileTabs(page)).toBeVisible();
    await expectCursorVisible(page, { top: 0, bottom: 364 });
    await closeKeyboard(page);
    await expect(toolbarMenu(page)).toBeVisible();
    await expect(paneTabs(page)).toBeVisible();
  });

  for (const offsetTop of [100, 250]) {
    test(`上端が ${offsetTop}px ずれても入力中のままで、先頭と末尾の行が見えること`, async ({
      page,
    }) => {
      await openCode(page);
      await typeAtEnd(page);
      await openKeyboard(page, 300, { offsetTop });
      await expect(paneTabs(page)).toBeHidden();
      const range = { top: offsetTop, bottom: offsetTop + 364 };
      await expectCursorVisible(page, range);
      await page.keyboard.press("ControlOrMeta+Home");
      await expectCursorVisible(page, range);
      await page.keyboard.press("ControlOrMeta+s");
      await expect(async () => {
        const toast = await page.getByTestId("playground-code-save-toast").boundingBox();
        expect(toast?.y).toBeGreaterThanOrEqual(range.top);
        expect((toast?.y ?? 0) + (toast?.height ?? 0)).toBeLessThanOrEqual(range.bottom);
      }).toPass();
      await closeKeyboard(page);
      await expect(paneTabs(page)).toBeVisible();
    });
  }

  test("入力中に保存と別のファイルのタブを押すと、1 回で動くこと", async ({ page }) => {
    await openCode(page);
    await page.getByTestId("playground-code-file-picker").click();
    await treeItem(page, "package.json").click();
    await typeAtEnd(page);
    await openKeyboard(page, 300);
    await expect(paneTabs(page)).toBeHidden();
    await page.getByTestId("playground-code-save").click();
    await expect(page.getByTestId("playground-code-save-toast")).toContainText("保存しました");
    await expect(paneTabs(page)).toBeHidden();
    const other = firstFileTab(page);
    await expect(other).toHaveAttribute("aria-selected", "false");
    await other.click();
    await expect(other).toHaveAttribute("aria-selected", "true");
  });

  test("入力中に拡大しても入力中のままで位置が変わらず、拡大したまま閉じると戻ること", async ({
    page,
  }) => {
    await openCode(page);
    await typeAtEnd(page);
    await openKeyboard(page, 300);
    await expect(paneTabs(page)).toBeHidden();
    const before = await editorSurface(page).boundingBox();
    await openKeyboard(page, 300, { scale: 2, offsetTop: 80 });
    await expect(paneTabs(page)).toBeHidden();
    expect(await editorSurface(page).boundingBox()).toStrictEqual(before);
    await openKeyboard(page, 300);
    await expect(paneTabs(page)).toBeHidden();
    await openKeyboard(page, 0, { scale: 2 });
    await expect(paneTabs(page)).toBeVisible();
  });

  test("入力していないときの拡大では、帯を隠さないこと", async ({ page }) => {
    await openCode(page);
    await openKeyboard(page, 0, { scale: 2 });
    await editorContent(page).click();
    await openKeyboard(page, 300, { scale: 2 });
    await expect(editorContent(page)).toBeFocused();
    await expect(paneTabs(page)).toBeVisible();
    await expect(toolbarMenu(page)).toBeVisible();
  });
});

test.describe("入力中の単独の画面（844×390）", () => {
  test.use({ viewport: { width: 844, height: 390 } });

  test("ファイルのタブと左のタブも隠れ、カーソルの行が見えること", async ({ page }) => {
    await openCode(page);
    await typeAtEnd(page);
    await openKeyboard(page, 180);
    await expect(toolbarMenu(page)).toBeHidden();
    await expect(paneTabs(page)).toBeHidden();
    await expect(fileTabs(page)).toBeHidden();
    await expectCursorVisible(page, { top: 0, bottom: 210 });
  });
});
