import { expect, test, type Locator, type Page } from "@playwright/test";

import { check, step } from "@fukuemon/e2e/caption";
import { closeKeyboard, openKeyboard } from "../../../../../playground/e2e/tests/fixtures/keyboard";
import { editorContent } from "../../../../../playground/e2e/tests/selectors/code-page";
import { delayFrameMessage } from "../../fixtures/delay-response";
import { connectRealPlayground } from "../../fixtures/real-playground";
import { articlePlaygroundRoot, sheetGrab, sheetPane } from "../../selectors/article-body";
import {
  frameActiveLine,
  frameCodeScroller,
  frameFileTabs,
  framePaneTabs,
  frameSave,
  frameStatusBar,
  frameToast,
  frameToolbar,
  realFrame,
  realFrameElement,
} from "../../selectors/real-frame";

const ARTICLE = "/articles/article-elements/playground-node/";
const SERVER = "article-detail-playground-open-node-server";
/** 足す行の数。低くした枠に収まらない長さにする */
const ADDED_LINES = 30;

type Box = { x: number; y: number; width: number; height: number };

const boxOf = async (target: Locator): Promise<Box> => {
  const box = await target.boundingBox();
  if (!box) throw new Error("要素が出ていない");
  return box;
};

async function openCode(page: Page, baseURL: string) {
  await connectRealPlayground(page, baseURL);
  await page.goto(`https://fukuemon.dev${ARTICLE}`);
  await page.getByTestId(SERVER).focus();
  await page.keyboard.press("Enter");
  await expect(editorContent(realFrame(page))).toBeVisible();
}

/** コードを押して末尾に行を足し、カーソルを末尾に置く */
async function typeAtEnd(page: Page) {
  await editorContent(realFrame(page)).click();
  await page.keyboard.press("ControlOrMeta+End");
  for (let line = 0; line < ADDED_LINES; line += 1) await page.keyboard.press("Enter");
}

/** カーソルの行が、エディタの見える範囲とキーボードの上に収まる */
async function expectCursorVisible(page: Page, keyboard: number) {
  const frame = realFrame(page);
  const bottom = (page.viewportSize()?.height ?? 0) - keyboard;
  await expect(async () => {
    const line = await boxOf(frameActiveLine(frame));
    const scroller = await boxOf(frameCodeScroller(frame));
    expect(line.y).toBeGreaterThanOrEqual(scroller.y - 1);
    expect(line.y + line.height).toBeLessThanOrEqual(scroller.y + scroller.height + 1);
    expect(line.y + line.height).toBeLessThanOrEqual(bottom + 1);
  }).toPass();
}

test.describe("入力中の記事の面（390×664）", () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test("面が広がって教材名の帯が隠れ、閉じると半分に戻ること", async ({ page, baseURL }) => {
    const frame = realFrame(page);
    await openCode(page, baseURL ?? "");
    await expect(frameToolbar(frame)).toBeVisible();
    await step(page, "もし 半分の面でコードを押して行を足し、キーボードが出る", async () => {
      await typeAtEnd(page);
      await openKeyboard(page, 400);
    });
    await check(page, "ならば 面が広がり、帯と取っ手が隠れ、タブとカーソルの行は残る", async () => {
      await expect(articlePlaygroundRoot(page)).toHaveAttribute("data-expanded");
      await expect(frameToolbar(frame)).toBeHidden();
      await expect(sheetGrab(page)).toBeHidden();
      await expect(frameFileTabs(frame)).toBeVisible();
      await expect(async () => {
        expect((await boxOf(sheetPane(page))).y).toBeCloseTo(6, 0);
      }).toPass();
      await expectCursorVisible(page, 400);
    });
    await step(page, "もし 保存する", async () => {
      await page.keyboard.press("ControlOrMeta+s");
    });
    await check(page, "ならば Toast はカーソルの行に重ならない", async () => {
      await expect(frameSave(frame)).toHaveAccessibleDescription("保存済み");
      await expect(async () => {
        const toast = await boxOf(frameToast(frame).first());
        const line = await boxOf(frameActiveLine(frame));
        expect(toast.y + toast.height <= line.y || toast.y >= line.y + line.height).toBe(true);
      }).toPass();
    });
    await step(page, "もし キーボードを閉じる", async () => {
      await closeKeyboard(page);
    });
    await check(page, "ならば 面が半分に戻り、帯が出る", async () => {
      await expect(sheetPane(page)).toHaveAttribute("data-at", "half");
      await expect(sheetGrab(page)).toBeVisible();
      await expect(frameToolbar(frame)).toBeVisible();
    });
  });

  test("記事と接続できない枠でも面が広がり、教材名の帯は残ること", async ({ page, baseURL }) => {
    await delayFrameMessage(page, {
      origin: "https://play.fukuemon.dev",
      type: "connect",
      ms: 600_000,
    });
    await openCode(page, baseURL ?? "");
    await editorContent(realFrame(page)).click();
    await openKeyboard(page, 300);
    await expect(async () => {
      expect((await boxOf(sheetPane(page))).y).toBeCloseTo(6, 0);
    }).toPass();
    await expect(frameToolbar(realFrame(page))).toBeVisible();
  });
});

test.describe("入力中の、左右に並ぶ低い記事（844×340）", () => {
  test.use({ viewport: { width: 844, height: 340 } });

  test("面が幅いっぱいに広がり、帯、行、タブが隠れ、閉じると戻ること", async ({
    page,
    baseURL,
  }) => {
    const frame = realFrame(page);
    await openCode(page, baseURL ?? "");
    const side = await boxOf(realFrameElement(page));
    await typeAtEnd(page);
    await openKeyboard(page, 170);
    await check(page, "ならば 面が幅いっぱいになり、帯、行、タブが隠れる", async () => {
      await expect(async () => {
        expect((await boxOf(sheetPane(page))).width).toBeCloseTo(844, 0);
      }).toPass();
      await expect(frameToolbar(frame)).toBeHidden();
      await expect(frameStatusBar(frame)).toBeHidden();
      await expect(frameFileTabs(frame)).toBeHidden();
      await expect(framePaneTabs(frame)).toBeHidden();
      await expectCursorVisible(page, 170);
    });
    await closeKeyboard(page);
    await check(page, "ならば 左右の並びに戻り、隠れたものが出る", async () => {
      await expect(async () => {
        expect((await boxOf(realFrameElement(page))).x).toBeCloseTo(side.x, 0);
      }).toPass();
      await expect(frameToolbar(frame)).toBeVisible();
      await expect(frameFileTabs(frame)).toBeVisible();
      await expect(framePaneTabs(frame)).toBeVisible();
    });
  });
});

test.describe("入力中の、幅の狭い低い記事（734×330）", () => {
  test.use({ viewport: { width: 734, height: 330 } });

  test("ファイルのタブと取っ手と状態の行が隠れ、カーソルの行が見えること", async ({
    page,
    baseURL,
  }) => {
    const frame = realFrame(page);
    await openCode(page, baseURL ?? "");
    await typeAtEnd(page);
    await openKeyboard(page, 170);
    await expect(frameFileTabs(frame)).toBeHidden();
    await expect(frameStatusBar(frame)).toBeHidden();
    await expect(sheetGrab(page)).toBeHidden();
    await expectCursorVisible(page, 170);
  });
});

test.describe("入力中の、幅 48rem 以上で高さのある記事（1024×768）", () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test("本文と面が左右に並んだままになること", async ({ page, baseURL }) => {
    await openCode(page, baseURL ?? "");
    const side = await boxOf(realFrameElement(page));
    await editorContent(realFrame(page)).click();
    await openKeyboard(page, 300);
    await expect(articlePlaygroundRoot(page)).toHaveAttribute("data-typing");
    await expect(articlePlaygroundRoot(page)).not.toHaveAttribute("data-expanded");
    expect((await boxOf(realFrameElement(page))).x).toBeCloseTo(side.x, 0);
    await expect(frameToolbar(realFrame(page))).toBeVisible();
  });
});
