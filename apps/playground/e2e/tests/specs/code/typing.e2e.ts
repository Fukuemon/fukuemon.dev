import { expect, type Page, test } from "@playwright/test";

import {
  closeKeyboard,
  expectLineInView,
  holdKeyboard,
  installKeyboardHold,
  openKeyboard,
} from "../../fixtures/keyboard";
import {
  editorActiveLine,
  editorContent,
  editorSurface,
  firstFileTab,
  newFileButton,
  newFileError,
  newFileInput,
  paneTabs,
  treeItem,
} from "../../selectors/code-page";
import { openCode } from "./steps";

/** 足す行の数。低くした画面に収まらない長さにする */
const ADDED_LINES = 40;
/** エディタの下端と、見えている領域の下端の間に残る余白の上限 */
const SURFACE_MARGIN = 24;

const toolbarMenu = (page: Page) => page.getByTestId("playground-code-menu");
const fileTabs = (page: Page) => page.getByTestId("playground-code-file-tabs");

/** カーソルの行が、エディタと、top から bottom までの見えている領域に収まる */
const expectCursorVisible = (page: Page, range: { top: number; bottom: number }) =>
  expectLineInView(editorActiveLine(page), editorSurface(page), range);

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

  test("ファイルの一覧の名前の欄でキーボードを開くと、ドロワーが見えている高さに収まること", async ({
    page,
  }) => {
    await openCode(page);
    await page.getByTestId("playground-code-file-picker").click();
    await treeItem(page, "package.json").focus();
    await newFileButton(page).click();
    await openKeyboard(page, 300, { offsetTop: 100 });
    const drawer = page.getByTestId("playground-code-file-drawer");
    await expect(async () => {
      expect(await drawer.boundingBox()).toMatchObject({ y: 100, height: 364 });
    }).toPass();
    await expect(async () => {
      const input = await newFileInput(page).boundingBox();
      expect(input?.y).toBeGreaterThanOrEqual(100);
      expect((input?.y ?? 0) + (input?.height ?? 0)).toBeLessThanOrEqual(464);
    }).toPass();
  });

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

test.describe("指で操作する単独の画面（390×664）", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  test("ファイルの一覧の名前の誤りの文が、名前の欄に重ならないこと", async ({ page }) => {
    await openCode(page);
    await page.getByTestId("playground-code-file-picker").click();
    await treeItem(page, "package.json").focus();
    await newFileButton(page).click();
    const input = newFileInput(page);
    await input.fill("package.json");
    await input.press("Enter");
    const message = newFileError(page);
    await expect(message).toBeVisible();
    await expect(async () => {
      const field = await input.boundingBox();
      // constraint: 文の要素の上の余白は、文の位置に数えない
      const textTop = await message.evaluate(
        (el) => el.getBoundingClientRect().top + parseFloat(getComputedStyle(el).paddingTop),
      );
      expect(textTop).toBeGreaterThanOrEqual((field?.y ?? 0) + (field?.height ?? 0));
    }).toPass();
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

/** 端末の向き。keyboard は、その向きでキーボードが覆う高さ */
const PORTRAIT = { width: 390, height: 844, keyboard: 400 };
const LANDSCAPE = { width: 844, height: 390, keyboard: 180 };

/** 単独の画面のエディタが、キーボードを除いて見えている領域の下端まで詰まる */
async function expectSurfaceFits(page: Page, bottom: number) {
  await expect(async () => {
    const box = await editorSurface(page).boundingBox();
    if (!box) throw new Error("エディタが出ていない");
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.height).toBeGreaterThan(0);
    expect(box.y + box.height).toBeLessThanOrEqual(bottom);
    expect(box.y + box.height).toBeGreaterThan(bottom - SURFACE_MARGIN);
  }).toPass();
}

/** 回す途中の `window` の `resize` だけの段階で、覆う高さの差が閉じたときの範囲に入る向き */
const SMALL_PORTRAIT = { width: 390, height: 664, keyboard: 300 };
const SMALL_LANDSCAPE = { width: 664, height: 390, keyboard: 180 };

for (const [from, to] of [
  [PORTRAIT, LANDSCAPE],
  [LANDSCAPE, PORTRAIT],
  [SMALL_PORTRAIT, SMALL_LANDSCAPE],
  [SMALL_LANDSCAPE, SMALL_PORTRAIT],
] as const) {
  test.describe(`入力中に拡大したまま回す単独の画面（${from.width}×${from.height} から）`, () => {
    test.use({ viewport: { width: from.width, height: from.height } });

    test("回した後の高さに合わせ直し、閉じると戻ること", async ({ page }) => {
      await installKeyboardHold(page);
      await openCode(page);
      await typeAtEnd(page);
      await openKeyboard(page, from.keyboard, { offsetTop: 100 });
      await openKeyboard(page, from.keyboard, { offsetTop: 100, scale: 2 });
      await expect(paneTabs(page)).toBeHidden();
      await holdKeyboard(page, { width: to.width, height: to.height });
      await expect(paneTabs(page)).toBeHidden();
      expect((await editorSurface(page).boundingBox())?.height).toBeGreaterThan(0);
      await openKeyboard(page, to.keyboard, { scale: 2 });
      const bottom = to.height - to.keyboard;
      await expect(paneTabs(page)).toBeHidden();
      // constraint: エディタとキーボードの間には、キーの列がある
      const bar = await page.getByTestId("playground-code-key-bar").boundingBox();
      await expectSurfaceFits(page, bottom - (bar?.height ?? 0));
      await expectCursorVisible(page, { top: 0, bottom });
      await openKeyboard(page, 0, { scale: 2 });
      await expect(paneTabs(page)).toBeVisible();
      await expect(toolbarMenu(page)).toBeVisible();
    });
  });
}
