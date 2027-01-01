import { expect, type Locator, type Page, test } from "@playwright/test";

import { EDGE_POINTS, pressedAt } from "../../fixtures/touch";
import {
  backLink,
  editorHelpButton,
  filePicker,
  fileBarControls,
  headerControls,
  paneTab,
  paneTabs,
  runButton,
  sampleMenu,
  sampleName,
  saveButton,
  sqlHelpButton,
  terminalKeys,
  terminalSelectKey,
  terminalText,
  terminalTextClose,
  toolbarMenu,
} from "../../selectors/code-page";
import { openCode } from "./steps";

const boxOf = async (target: Locator) => {
  const box = await target.boundingBox();
  if (!box) throw new Error("要素が出ていない");
  return box;
};

/** 押せる範囲の端の 4 点が、全部そのボタンになることを確かめる */
async function expectOwnTargets(target: Locator, name: string) {
  for (const [dx, dy] of EDGE_POINTS) {
    await expect
      .soft(await pressedAt(target, dx, dy), `${name} の中心から ${dx}, ${dy}`)
      .toBe(name);
  }
}

/** 要素が画面の幅に収まり、縦の中心がそろう（折り返していない） */
async function expectOneRow(page: Page, targets: Locator[]) {
  const width = page.viewportSize()?.width ?? 0;
  const boxes = await Promise.all(targets.map(boxOf));
  const centers = boxes.map((box) => Math.round(box.y + box.height / 2));
  expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(2);
  for (const box of boxes) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  }
}

test.describe("幅 320px のヘッダとファイルのタブ", () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

  test("React のサンプルの名前が、省略されずに全部出ること", async ({ page }) => {
    await openCode(page, "?sample=react-vite");
    await expect(sampleName(page)).toHaveText("React（Vite）");
    await expect
      .poll(() => sampleName(page).evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThanOrEqual(0);
  });

  test("ヘッダとファイルのタブの操作が、折り返さず、画面の幅に収まること", async ({ page }) => {
    await openCode(page, "?sample=react-vite");
    await expect(saveButton(page)).toBeVisible();
    await expectOneRow(page, await headerControls(page).all());
    await expectOneRow(page, fileBarControls(page));
  });

  test("文字が 200% でも、戻る、実行、「…」とファイルのタブの操作が画面の幅に収まること", async ({
    page,
  }) => {
    await openCode(page, "?sample=react-vite");
    await expect(saveButton(page)).toBeVisible();
    await page.addStyleTag({ content: "html { font-size: 200% }" });
    const controls = [backLink(page), runButton(page), toolbarMenu(page), ...fileBarControls(page)];
    for (const control of controls) {
      await expect(control).toBeInViewport({ ratio: 1 });
    }
    // constraint: 名前を詰めた後も、サンプルのメニューを押せる幅を、詰める前の 32px より狭くしない
    expect((await boxOf(sampleMenu(page))).width).toBeGreaterThanOrEqual(32);
  });
});

test.describe("触る端末の押せる範囲", () => {
  test.use({ viewport: { width: 360, height: 664 }, hasTouch: true, isMobile: true });

  test("「保存」と隣の「?」が、それぞれ 44×44px で押せること", async ({ page }) => {
    await openCode(page);
    await expect(saveButton(page)).toBeVisible();
    await expectOwnTargets(saveButton(page), "保存");
    await expectOwnTargets(editorHelpButton(page), "エディタの操作のヘルプ");
  });

  test("SQL だけの画面で、「保存」と隣の「?」が、それぞれ 44×44px で押せること", async ({
    page,
  }) => {
    await openCode(page, "?runtimes=sql");
    await expect(sqlHelpButton(page)).toBeVisible();
    await expectOwnTargets(saveButton(page), "保存");
    await expectOwnTargets(sqlHelpButton(page), "SQL の入力欄の操作のヘルプ");
  });

  test("「ファイル」が 44×44px で押せること", async ({ page }) => {
    await openCode(page);
    await expect(filePicker(page)).toBeVisible();
    await expectOwnTargets(filePicker(page), "ファイル");
  });

  for (const height of [664, 520]) {
    test(`高さ ${height}px で、「ターミナルに戻る」が 44×44px で押せること`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height });
      await openCode(page);
      await paneTab(page, "ターミナル").click();
      await terminalSelectKey(page).click();
      await expectOwnTargets(terminalTextClose(page), "ターミナルに戻る");
    });
  }

  test("320×520px で、文字の面の末尾と補助のキーが、下のタブの帯に隠れないこと", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 520 });
    await openCode(page);
    await paneTab(page, "ターミナル").click();
    const keys = await boxOf(terminalKeys(page));
    expect(keys.y + keys.height).toBeLessThanOrEqual((await boxOf(paneTabs(page))).y);
    await terminalSelectKey(page).click();
    const text = await boxOf(terminalText(page));
    const back = await boxOf(terminalTextClose(page));
    expect(text.y + text.height).toBeLessThanOrEqual(back.y);
    expect(back.y + back.height).toBeLessThanOrEqual((await boxOf(paneTabs(page))).y);
  });
});
