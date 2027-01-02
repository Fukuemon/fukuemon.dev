import { expect, test, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

import { check, step } from "@fukuemon/e2e/caption";
import {
  editorContent,
  paneTabs,
  rootElement,
  sqlContent,
  terminalTextarea,
} from "../../../../../playground/e2e/tests/selectors/code-page";
import { delayFrameMessage } from "../../fixtures/delay-response";
import { connectRealPlayground, firstEmbedAsSql } from "../../fixtures/real-playground";
import { center, fingers } from "../../fixtures/touch";
import {
  articlePane,
  barPane,
  barRun,
  barSave,
  codeBlocks,
  codeOpen,
  paneDismiss,
  sheetPaneSplit,
  discardConfirm,
  discardDialog,
  sectionSwitch,
  sheetGrab,
  sheetGrabLine,
  sheetPane,
} from "../../selectors/article-body";
import {
  frameBand,
  frameBandName,
  frameClose,
  frameCodeLines,
  frameCodeScroller,
  frameLog,
  frameMenu,
  frameMenuItem,
  framePanelTab,
  framePanelTabs,
  framePreview,
  frameRun,
  frameSave,
  frameSqlResult,
  frameSqlRun,
  frameSqlTopTab,
  frameStatusBar,
  realFrame,
  realFrameElement,
} from "../../selectors/real-frame";
import {
  siteHeaderBar,
  siteHeaderThemeItem,
  siteHeaderThemeReady,
} from "../../selectors/site-header";
import { isRaisedAndStill } from "../../widgets/waits/raised-sheet";

const ARTICLE = "/articles/article-elements/playground-node/";
const SERVER = "article-detail-playground-open-node-server";
const OAUTH = "article-detail-playground-open-oauth-code-flow";
const EDIT = "// edited-in-article";
/** 記事のページの先頭から目的の要素へ着くまでに押す Tab の上限 */
const MAX_TABS = 60;

async function openArticle(page: Page, baseURL: string, rewrite?: (html: string) => string) {
  await connectRealPlayground(page, baseURL, rewrite);
  await page.goto(`https://fukuemon.dev${ARTICLE}`);
}

/** キーボードで押す */
async function press(page: Page, testId: string) {
  await page.getByTestId(testId).focus();
  await page.keyboard.press("Enter");
}

/** 目的の要素にフォーカスが移るまで Tab を押す */
async function tabTo(page: Page, target: Locator) {
  for (let count = 0; count < MAX_TABS; count += 1) {
    if (await target.evaluate((element) => element.matches(":focus"))) break;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

/** 目的の要素にフォーカスが移るまで Shift+Tab を押す */
async function shiftTabTo(page: Page, target: Locator) {
  for (let count = 0; count < MAX_TABS; count += 1) {
    if (await target.evaluate((element) => element.matches(":focus"))) break;
    await page.keyboard.press("Shift+Tab");
  }
  await expect(target).toBeFocused();
}

const waitForEditor = (page: Page) => expect(editorContent(realFrame(page))).toBeVisible();

async function pressBar(page: Page, pane: Parameters<typeof barPane>[1]) {
  await barPane(page, pane).focus();
  await page.keyboard.press("Enter");
}

test.describe("実際の枠をつないだ記事（幅 390）", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("キーボードだけで、コードを開き、書き換え、保存し、本文へ戻れ、読み込み直しても残ること", async ({
    page,
    baseURL,
  }) => {
    await openArticle(page, baseURL ?? "");
    const frame = realFrame(page);

    await step(page, "もし 「エディタで開く」を押す", async () => {
      await press(page, SERVER);
    });
    await check(page, "ならば コードが開く", async () => {
      await waitForEditor(page);
      await expect(barPane(page, "terminal")).toBeVisible();
    });
    await step(page, "もし 書き換えて「保存」を押す", async () => {
      await tabTo(page, editorContent(frame));
      await page.keyboard.type(EDIT);
      await page.keyboard.press("Escape");
      await shiftTabTo(page, frameSave(frame));
      await page.keyboard.press("Enter");
    });
    await check(page, "ならば 保存される", async () => {
      await expect(frameSave(frame)).toHaveAccessibleDescription("保存済み");
    });
    await step(page, "もし 「記事」を押す", async () => {
      await tabTo(page, barPane(page, "article"));
      await page.keyboard.press("Enter");
    });
    await check(page, "ならば 本文へ戻る", async () => {
      await expect(barPane(page, "article")).toBeHidden();
      await expect(articlePane(page)).toBeHidden();
      await expect(page.getByTestId(SERVER)).toBeInViewport();
      await expect(page.getByTestId(SERVER)).toBeFocused();
    });
    await step(page, "もし 読み込み直して、もう一度開く", async () => {
      await page.reload();
      await tabTo(page, page.getByTestId(SERVER));
      await page.keyboard.press("Enter");
    });
    await check(page, "ならば 保存した内容が残る", async () => {
      await expect(editorContent(frame)).toContainText(EDIT);
    });
  });

  test("下のバーでペインを選ぶと枠の中が替わり、枠の帯に「実行」と、エディタでだけ「保存」が出ること", async ({
    page,
    baseURL,
  }) => {
    await openArticle(page, baseURL ?? "");
    const frame = realFrame(page);
    await press(page, SERVER);
    await waitForEditor(page);
    await expect(barPane(page, "log")).toBeVisible();

    await expect(frameRun(frame)).toBeVisible();
    await expect(frameSave(frame)).toBeVisible();
    await expect(barSave(page)).toBeHidden();
    await expect(barRun(page)).toBeHidden();

    await pressBar(page, "log");
    await expect(frameLog(frame)).toBeVisible();
    await expect(editorContent(frame)).toBeHidden();
    await expect(frameRun(frame)).toBeVisible();
    await expect(frameSave(frame)).toBeHidden();

    await pressBar(page, "terminal");
    await expect(terminalTextarea(frame)).toBeFocused();
    await expect(frameLog(frame)).toBeHidden();

    await pressBar(page, "preview");
    await expect(framePreview(frame)).toBeVisible();
    await expect(terminalTextarea(frame)).toBeHidden();

    await pressBar(page, "editor");
    await expect(editorContent(frame)).toBeFocused();
    await expect(framePreview(frame)).toBeHidden();

    await expect(paneTabs(frame)).toBeHidden();
    await expect(framePanelTabs(frame)).toBeHidden();
  });
});

test.describe("実際の枠をつないだ記事（指の操作、幅 390）", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("長い行のコードを左右になぞると、コードが折り返して横に動かず、ペインは切り替わらないこと", async ({
    page,
    baseURL,
  }) => {
    await openArticle(page, baseURL ?? "");
    const frame = realFrame(page);
    await page.getByTestId(SERVER).click();
    await waitForEditor(page);
    // constraint: 接続の前に押すと、枠は expand を送らない
    await expect(barPane(page, "terminal")).toBeVisible();
    // constraint: 面が動いている間に枠の中を押すと、クリックが外れることがある
    await expect.poll(() => isRaisedAndStill(sheetPane(page))).toBe(true);
    await editorContent(frame).click();
    await page.keyboard.press("ControlOrMeta+Home");
    await page.keyboard.type(`// ${"long ".repeat(40)}`);
    await page.keyboard.press("Home");
    const scroller = frameCodeScroller(frame);
    await expect
      .poll(() => scroller.evaluate((element) => element.scrollWidth - element.clientWidth))
      .toBeLessThanOrEqual(1);
    await expect(scroller).toHaveJSProperty("scrollLeft", 0);

    // constraint: コードを押すと面が全面へ広がるので、止まる前に測った座標は指を置くときにずれる
    await expect(sheetPane(page)).toHaveAttribute("data-at", "full");
    await expect.poll(() => isRaisedAndStill(sheetPane(page))).toBe(true);
    const line = await center(frameCodeLines(frame).first());
    const box = await realFrameElement(page).boundingBox();
    const from = { x: (box?.x ?? 0) + (box?.width ?? 0) - 60, y: line.y };
    const finger = await fingers(page);
    await finger.drag(from, { x: from.x - 200, y: from.y });

    await expect(scroller).toHaveJSProperty("scrollLeft", 0);
    await expect(barPane(page, "editor")).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("実際の枠をつないだ記事（幅 1280）", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("枠の上にエディタ、下にタブが並び、枠の「保存」が出ること", async ({ page, baseURL }) => {
    await openArticle(page, baseURL ?? "");
    const frame = realFrame(page);
    await page.getByTestId(SERVER).click();
    await waitForEditor(page);

    await expect(frameSave(frame)).toBeVisible();
    for (const name of ["プレビュー", "ログ", "ターミナル"]) {
      await expect(framePanelTab(frame, name)).toBeVisible();
    }
    await expect
      .poll(async () => {
        const editor = await editorContent(frame).boundingBox();
        const tabs = await framePanelTabs(frame).boundingBox();
        return !!editor && !!tabs && editor.y < tabs.y;
      })
      .toBe(true);
  });

  test("別の節の教材に切り替えると、保存してから切り替わること", async ({ page, baseURL }) => {
    await openArticle(page, baseURL ?? "");
    const frame = realFrame(page);
    await page.getByTestId(SERVER).click();
    await waitForEditor(page);
    await editorContent(frame).click();
    await page.keyboard.type(EDIT);

    await page.getByTestId(OAUTH).click();
    await expect(realFrameElement(page)).toHaveAttribute("title", "Node の実行環境");
    await expect(editorContent(frame)).not.toContainText(EDIT);
    await expect(discardDialog(page)).toBeHidden();

    await page.getByTestId(SERVER).click();
    await expect(editorContent(frame)).toContainText(EDIT);
    await expect(discardDialog(page)).toBeHidden();
  });

  test("SQL だけの教材で DB を書き換えた後は、押した直後にスクロールしても、確認が 1 回出て切り替わること", async ({
    page,
    baseURL,
  }) => {
    await delayFrameMessage(page, {
      origin: "https://play.fukuemon.dev",
      type: "prepare-switch",
      ms: 1000,
    });
    await openArticle(page, baseURL ?? "", firstEmbedAsSql);
    const frame = realFrame(page);
    await page.getByTestId(SERVER).click();
    await expect(sqlContent(frame)).toBeVisible();
    await sqlContent(frame).click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("create table written (id int)");
    await frameSqlRun(frame).click();
    await expect(frameSqlResult(frame)).toBeVisible();

    // constraint: 枠の応答より前にスクロールが起きるように、応答を遅らせて、押すのと送るのを同じ処理で行う
    await page.getByTestId(OAUTH).evaluate((button: HTMLElement) => {
      button.click();
      button.scrollIntoView({ block: "start" });
    });
    await expect(discardDialog(page)).toHaveCount(1);
    await expect(discardDialog(page)).toContainText("SQL で変えたデータ");
    await discardConfirm(page).click();

    await expect(editorContent(frame)).toBeVisible();
    await expect(discardDialog(page)).toBeHidden();
    await expect(sectionSwitch(page)).toBeHidden();
  });

  test("記事の明るさを替えると、枠の色も替わること", async ({ page, baseURL }) => {
    await openArticle(page, baseURL ?? "");
    const frame = realFrame(page);
    await page.getByTestId(SERVER).click();
    await waitForEditor(page);

    for (const theme of ["dark", "light"]) {
      await siteHeaderThemeReady(page).click();
      await siteHeaderThemeItem(page, theme).click();
      await expect(rootElement(frame)).toHaveAttribute("data-theme", theme);
    }
  });
});

type Box = NonNullable<Awaited<ReturnType<Locator["boundingBox"]>>>;

const boxOf = async (target: Locator): Promise<Box> => {
  const box = await target.boundingBox();
  if (!box) throw new Error("要素が出ていない");
  return box;
};

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** 下のバーより上で、エディタのスクロールの領域に収まって見えるコードの行数。端の行は見える割合で数える */
async function visibleCodeLines(page: Page) {
  const frame = realFrame(page);
  const scroller = await boxOf(frameCodeScroller(frame));
  const line = await boxOf(frameCodeLines(frame).first());
  const bar = await boxOf(barPane(page, "article"));
  const bottom = Math.min(scroller.y + scroller.height, bar.y);
  return (bottom - line.y) / line.height;
}

for (const [width, height, top, lines] of [
  [390, 664, 232, 12],
  [320, 568, 199, 9],
] as const) {
  test.describe(`実際の枠をつないだ記事の半分の面（${width}×${height}）`, () => {
    test.use({ viewport: { width, height } });

    test("コードの行が下のバーに隠れず、取っ手が教材名と「…」に重ならず、「…」で面の高さが変わらないこと", async ({
      page,
      baseURL,
    }) => {
      await openArticle(page, baseURL ?? "");
      const frame = realFrame(page);
      await press(page, SERVER);
      await waitForEditor(page);
      await expect(frameRun(frame)).toBeVisible();
      await expect(barSave(page)).toBeHidden();

      // constraint: 面の高さが遷移する間は位置が定まらないので、上端が着くまで測り直す
      await expect(async () => {
        expect((await boxOf(sheetPane(page))).y).toBeCloseTo(top, 0);
        expect(await visibleCodeLines(page)).toBeGreaterThanOrEqual(lines);

        expect(overlaps(await boxOf(sheetGrab(page)), await boxOf(frameMenu(frame)))).toBe(false);
        expect(overlaps(await boxOf(sheetGrab(page)), await boxOf(frameRun(frame)))).toBe(false);
        // constraint: 教材名は押せないので、取っ手の線と字が重ならないことを見る
        const line = await boxOf(sheetGrabLine(page));
        expect(line.y + line.height).toBeLessThanOrEqual((await boxOf(frameBandName(frame))).y);
      }).toPass();

      const paneHeight = (await boxOf(articlePane(page))).height;
      await frameMenu(frame).click();
      await expect(frameMenuItem(frame, "restart")).toBeVisible();
      expect((await boxOf(articlePane(page))).height).toBe(paneHeight);
    });
  });
}

/** 枠への接続のメッセージを、テストの間は届かないようにする */
const holdConnect = (page: Page) =>
  delayFrameMessage(page, {
    origin: "https://play.fukuemon.dev",
    type: "connect",
    ms: 600_000,
  });

/** 記事と接続できないまま、面を開いて枠を出す */
async function openUnconnected(page: Page, baseURL: string) {
  await holdConnect(page);
  await openArticle(page, baseURL);
  await press(page, SERVER);
  await waitForEditor(page);
}

test.describe("記事と接続できない枠の面（390×664）", () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test("取っ手の線が帯の字に重ならず、「…」と「実行」が押せること", async ({ page, baseURL }) => {
    await openUnconnected(page, baseURL ?? "");
    const frame = realFrame(page);

    await expect(async () => {
      expect((await boxOf(sheetPane(page))).y).toBeCloseTo(232, 0);
      const line = await boxOf(sheetGrabLine(page));
      expect(line.y + line.height).toBeLessThanOrEqual((await boxOf(frameBandName(frame))).y);
      const grab = await boxOf(sheetGrab(page));
      expect(overlaps(grab, await boxOf(frameMenu(frame)))).toBe(false);
      expect(overlaps(grab, await boxOf(frameRun(frame)))).toBe(false);
    }).toPass();
    await frameMenu(frame).click();
    await expect(frameMenuItem(frame, "restart")).toBeVisible();
  });
});

test.describe("記事と接続できない枠の面（375×667）", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("半分と全面のどちらでも、取っ手が「実行」に重ならないこと", async ({ page, baseURL }) => {
    await openUnconnected(page, baseURL ?? "");
    const frame = realFrame(page);
    const expectClear = async (stop: "half" | "full", top: number) => {
      await expect(sheetPane(page)).toHaveAttribute("data-at", stop);
      await expect(async () => {
        expect((await boxOf(sheetPane(page))).y).toBeCloseTo(top, 0);
        expect((await boxOf(realFrameElement(page))).y).toBeCloseTo(top, 0);
        expect(overlaps(await boxOf(sheetGrab(page)), await boxOf(frameRun(frame)))).toBe(false);
      }).toPass();
    };

    await expectClear("half", 233);
    await press(page, "article-detail-sheet-height");
    await expectClear("full", 14);
  });
});

const SQL_TABS = ["エディタ", "結果", "テーブル", "ER 図"];

for (const [width, height, halfTop] of [
  [390, 664, 232],
  [320, 568, 199],
] as const) {
  test.describe(`記事と接続できない SQL の枠の面（${width}×${height}）`, () => {
    test.use({ viewport: { width, height } });

    test("全面では取っ手の段が空き、上端のタブを押して切り替えられること", async ({
      page,
      baseURL,
    }) => {
      await holdConnect(page);
      await openArticle(page, baseURL ?? "", firstEmbedAsSql);
      const frame = realFrame(page);
      await press(page, SERVER);
      await expect(sqlContent(frame)).toBeVisible();

      await expect(async () => {
        expect((await boxOf(sheetPane(page))).y).toBeCloseTo(halfTop, 0);
        expect((await boxOf(realFrameElement(page))).y).toBeCloseTo(halfTop, 0);
      }).toPass();

      await press(page, "article-detail-sheet-height");
      await expect(sheetPane(page)).toHaveAttribute("data-at", "full");
      await expect(async () => {
        expect((await boxOf(sheetPane(page))).y).toBeCloseTo(14, 0);
        expect((await boxOf(realFrameElement(page))).y).toBeCloseTo(14 + 44, 0);
        for (const name of SQL_TABS) {
          const tab = await boxOf(frameSqlTopTab(frame, name));
          expect(overlaps(await boxOf(sheetGrab(page)), tab)).toBe(false);
        }
      }).toPass();

      for (const name of ["結果", "テーブル"]) {
        const tab = await boxOf(frameSqlTopTab(frame, name));
        await page.mouse.click(tab.x + tab.width / 2, tab.y + tab.height / 2);
        await expect(frameSqlTopTab(frame, name)).toHaveAttribute("aria-selected", "true");
        await expect(sheetPane(page)).toHaveAttribute("data-at", "full");
      }
    });

    test("「記事」で閉じて「コード」で開き直しても、選んでいたタブが残ること", async ({
      page,
      baseURL,
    }) => {
      await holdConnect(page);
      await openArticle(page, baseURL ?? "", firstEmbedAsSql);
      const tables = frameSqlTopTab(realFrame(page), "テーブル");
      await press(page, SERVER);
      await expect(sqlContent(realFrame(page))).toBeVisible();
      // constraint: 面が動いている間に枠の中を押すと、クリックがタブから外れることがある
      await expect.poll(() => isRaisedAndStill(sheetPane(page))).toBe(true);
      await tables.click();
      await expect(tables).toHaveAttribute("aria-selected", "true");

      await barPane(page, "article").click();
      await expect(articlePane(page)).toBeHidden();
      await codeOpen(page).click();
      await expect.poll(() => isRaisedAndStill(sheetPane(page))).toBe(true);
      await expect(tables).toHaveAttribute("aria-selected", "true");
    });
  });
}

test.describe("記事と接続した SQL の枠の全面（390×664）", () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test("取っ手の段を空けず、枠が面の上端から始まること", async ({ page, baseURL }) => {
    await openArticle(page, baseURL ?? "", firstEmbedAsSql);
    await press(page, SERVER);
    await expect(sqlContent(realFrame(page))).toBeVisible();
    await expect(frameSave(realFrame(page))).toBeVisible();
    await expect(frameRun(realFrame(page))).toBeVisible();

    await press(page, "article-detail-sheet-height");
    await expect(sheetPane(page)).toHaveAttribute("data-at", "full");
    await expect(async () => {
      expect((await boxOf(sheetPane(page))).y).toBeCloseTo(14, 0);
      expect((await boxOf(realFrameElement(page))).y).toBeCloseTo(14, 0);
    }).toPass();
  });
});

test.describe("高さの低い、幅の狭い記事（667×375）", () => {
  test.use({ viewport: { width: 667, height: 375 } });

  test("「保存」と「実行」は下のバーの段に出て、枠の帯には出ず、状態の行も出ないこと", async ({
    page,
    baseURL,
  }) => {
    await openArticle(page, baseURL ?? "");
    const frame = realFrame(page);
    await press(page, SERVER);
    await waitForEditor(page);

    await expect(barSave(page)).toBeVisible();
    await expect(barRun(page)).toBeVisible();
    await expect(frameSave(frame)).toBeHidden();
    await expect(frameRun(frame)).toBeHidden();
    await expect(frameStatusBar(frame)).toBeHidden();
  });
});

test.describe("向きを往復する、実際の枠の記事", () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test("戻した後は、枠の帯にだけ「保存」と「実行」が出ること", async ({ page, baseURL }) => {
    await openArticle(page, baseURL ?? "");
    const frame = realFrame(page);
    await press(page, SERVER);
    await waitForEditor(page);
    await expect(barSave(page)).toBeHidden();

    await page.setViewportSize({ width: 667, height: 375 });
    await expect(barSave(page)).toBeVisible();
    await page.setViewportSize({ width: 390, height: 664 });

    await expect(barSave(page)).toBeHidden();
    await expect(barRun(page)).toBeHidden();
    await expect(frameSave(frame)).toBeVisible();
    await expect(frameRun(frame)).toBeVisible();
    await expect(frameStatusBar(frame)).toBeHidden();
  });
});

test.describe("実際の枠をつないだ記事の axe", () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test("面を閉じた状態と開いた状態で、axe の違反が無いこと", async ({ page, baseURL }) => {
    await openArticle(page, baseURL ?? "");
    expect(await violations(page)).toEqual([]);
    await press(page, SERVER);
    await waitForEditor(page);
    expect(await violations(page)).toEqual([]);
  });

  test("SQL だけの教材を開いた状態でも、axe の違反が無いこと", async ({ page, baseURL }) => {
    await openArticle(page, baseURL ?? "", firstEmbedAsSql);
    await press(page, SERVER);
    await expect(sqlContent(realFrame(page))).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
});

async function violations(page: Page) {
  // constraint: コードの枠は、横に収まらないと分かった後にキーボードの対象になるので、それを待ってから調べる
  await expect
    .poll(() =>
      codeBlocks(page).evaluateAll(
        (blocks) =>
          blocks.filter((b) => b.scrollWidth > b.clientWidth && !b.hasAttribute("tabindex")).length,
      ),
    )
    .toBe(0);
  const result = await new AxeBuilder({ page }).analyze();
  return result.violations.map((violation) => ({
    id: violation.id,
    nodes: violation.nodes.map((node) => node.target.join(" ")),
  }));
}

/** 画面の中の上端と高さ */
const topAndHeight = (element: Locator) =>
  element.evaluate((node) => {
    const { top, height } = node.getBoundingClientRect();
    return { top, height };
  });

test.describe("PC の面の「✕」と行の高さ（本物の枠）", () => {
  test.use({ viewport: { width: 1470, height: 803 } });

  test("帯の上端と高さが、枠の行と同じになること", async ({ page, baseURL }) => {
    await openArticle(page, baseURL ?? "");
    await page.getByTestId(SERVER).click();
    const frame = realFrame(page);
    await expect(frameClose(frame)).toBeVisible();
    await expect(paneDismiss(page)).toBeHidden();
    for (const [size, height] of [
      [{ width: 1470, height: 803 }, 54],
      [{ width: 1280, height: 500 }, 48],
      [{ width: 1600, height: 500 }, 56],
    ] as const) {
      await page.setViewportSize(size);
      await expect(async () => {
        // constraint: 枠の中の位置は、枠の上端（面の上の余白の 12px）を足して比べる
        const slot = await topAndHeight(realFrameElement(page));
        const row = await topAndHeight(frameBand(frame));
        const header = await topAndHeight(siteHeaderBar(page));
        expect(row.height).toBe(height);
        expect(header).toStrictEqual({ top: slot.top + row.top, height: row.height });
      }).toPass();
    }
  });

  test("境目から Tab を押すと「実行」「…」「✕」の順に移り、「✕」を Enter で押すと開いたボタンに戻ること", async ({
    page,
    baseURL,
  }) => {
    await openArticle(page, baseURL ?? "");
    await press(page, SERVER);
    const frame = realFrame(page);
    await expect(frameClose(frame)).toBeVisible();
    await expect(frameRun(frame)).toBeEnabled();
    await sheetPaneSplit(page).focus();
    for (const target of [frameRun(frame), frameMenu(frame), frameClose(frame)]) {
      await page.keyboard.press("Tab");
      await expect(target).toBeFocused();
    }
    await page.keyboard.press("Enter");
    await expect(articlePane(page)).toBeHidden();
    await expect(page.getByTestId(SERVER)).toBeFocused();
    await press(page, SERVER);
    await expect(frameClose(frame)).toHaveCount(1);
    await expect(paneDismiss(page)).toBeHidden();
  });
});
