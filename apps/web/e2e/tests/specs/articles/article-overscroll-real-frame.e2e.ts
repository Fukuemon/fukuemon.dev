import { expect, type Locator, type Page, test } from "@playwright/test";

import { openKeyboard } from "../../../../../playground/e2e/tests/fixtures/keyboard";
import { editorContent } from "../../../../../playground/e2e/tests/selectors/code-page";
import { present } from "../../fixtures/present";
import { connectRealPlayground } from "../../fixtures/real-playground";
import { fingers, rest } from "../../fixtures/touch";
import {
  codeOpen,
  paneEmbedFrame,
  playgroundEmbedFrame,
  sheetGrab,
  sheetPane,
} from "../../selectors/article-body";
import {
  frameCodeLines,
  frameCodeScroller,
  frameKeyBar,
  frameKeyBarScroller,
  frameRoot,
  frameToolbar,
  realFrame,
} from "../../selectors/real-frame";

const ARTICLE = "/articles/article-elements/playground-node/";
const ORIGIN = "https://fukuemon.dev";
const LINES = Array.from({ length: 120 }, (_, index) => `// ${index + 1}`).join("\n");
/** 払う距離（px） */
const DISTANCE = 150;

// constraint: Chromium は isMobile でないと、面の端の払いを iframe の外へ伝えないので、直す前の動きが出ない
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const openPane = async (page: Page, baseURL: string) => {
  await connectRealPlayground(page, baseURL);
  await page.goto(`${ORIGIN}${ARTICLE}`);
  await codeOpen(page).click();
  await expect(editorContent(realFrame(page))).toBeVisible();
};

/** 中身を入れてからフォーカスを外し、入力で全面になった面を半分に戻す */
const fillEditor = async (page: Page, text: string) => {
  const content = editorContent(realFrame(page));
  await content.fill(text);
  await content.blur();
  await expect(sheetPane(page)).toHaveAttribute("data-at", "full");
  await sheetGrab(page).click();
  await expect(sheetPane(page)).toHaveAttribute("data-at", "half");
};

const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

/** target の上端から少し下を起点に、指を 1 回動かす */
const drag = async (page: Page, target: Locator, by: { x: number; y: number }) => {
  const box = present(await target.boundingBox());
  const from = { x: box.x + box.width / 2, y: box.y + Math.min(box.height / 2, DISTANCE) };
  const finger = await fingers(page);
  await finger.drag(from, { x: from.x + by.x, y: from.y + by.y });
  await rest(page);
};

const expectArticleStays = async (page: Page, target: Locator) => {
  const before = await scrollY(page);
  await drag(page, target, { x: 0, y: -DISTANCE });
  expect(await scrollY(page)).toBe(before);
};

test("記事の枠のエディタを末尾まで送った後に上へ払っても、記事は動かない", async ({
  page,
  baseURL,
}) => {
  await openPane(page, baseURL ?? "");
  await fillEditor(page, LINES);
  const scroller = frameCodeScroller(realFrame(page));
  await scroller.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect(frameCodeLines(realFrame(page)).last()).toHaveText("// 120");

  await expectArticleStays(page, scroller);
  await expectArticleStays(page, scroller);
});

test("記事の枠の、中身が短くて送れないエディタを払っても、記事は動かない", async ({
  page,
  baseURL,
}) => {
  await openPane(page, baseURL ?? "");
  await fillEditor(page, "// 1");

  await expectArticleStays(page, frameCodeScroller(realFrame(page)));
});

test("記事の枠の見出しの帯を払っても、記事は動かない", async ({ page, baseURL }) => {
  await openPane(page, baseURL ?? "");

  await expectArticleStays(page, frameToolbar(realFrame(page)));
});

test("枠の文書の根の指定を外すと、見出しの帯を払った分だけ記事が動く", async ({
  page,
  baseURL,
}) => {
  await openPane(page, baseURL ?? "");
  await frameRoot(realFrame(page)).evaluate((element) => {
    element.style.overscrollBehaviorY = "auto";
  });
  const before = await scrollY(page);

  await drag(page, frameToolbar(realFrame(page)), { x: 0, y: -DISTANCE });

  await expect.poll(() => scrollY(page)).toBeGreaterThan(before);
});

test("記事の枠のキーの段を縦に払っても記事は動かず、横に払うとキーが送られる", async ({
  page,
  baseURL,
}) => {
  await openPane(page, baseURL ?? "");
  await editorContent(realFrame(page)).click();
  await openKeyboard(page, 300);
  const bar = frameKeyBar(realFrame(page));
  await expect(bar).toBeVisible();

  await expectArticleStays(page, bar);

  const keys = frameKeyBarScroller(realFrame(page));
  await drag(page, keys, { x: -DISTANCE, y: 0 });
  await expect.poll(() => keys.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
});

test("記事の枠のエディタは、長い行を横に払うと送られる", async ({ page, baseURL }) => {
  await openPane(page, baseURL ?? "");
  await fillEditor(page, `// ${"long ".repeat(60)}`);
  const scroller = frameCodeScroller(realFrame(page));
  await scroller.evaluate((element) => {
    element.scrollLeft = 0;
  });

  await drag(page, scroller, { x: -DISTANCE, y: 0 });

  await expect.poll(() => scroller.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
});

test("記事の枠の面は、取っ手を押すと全面になり、もう一度押すと半分に戻る", async ({
  page,
  baseURL,
}) => {
  await openPane(page, baseURL ?? "");

  await sheetGrab(page).click();
  await expect(sheetPane(page)).toHaveAttribute("data-at", "full");
  await sheetGrab(page).click();
  await expect(sheetPane(page)).toHaveAttribute("data-at", "half");
});

test.describe("PC の幅", () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false });

  test("枠は固定した横の面の中にあり、本文の流れの中には置かれない", async ({ page, baseURL }) => {
    await connectRealPlayground(page, baseURL ?? "");
    await page.goto(`${ORIGIN}${ARTICLE}`);
    await page.getByTestId("article-detail-playground-open-node-server").click();
    await expect(editorContent(realFrame(page))).toBeVisible();

    await expect(sheetPane(page)).toHaveCSS("position", "fixed");
    await expect(paneEmbedFrame(page)).toHaveCount(1);
    await expect(playgroundEmbedFrame(page)).toHaveCount(1);
  });
});
