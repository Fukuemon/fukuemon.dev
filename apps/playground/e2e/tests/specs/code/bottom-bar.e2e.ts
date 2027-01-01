import { expect, type Locator, type Page, test } from "@playwright/test";

import {
  driveFakeRuntime,
  emitFakeConsole,
  fakeCommandOutput,
  fakeRuntimeFlags,
} from "../../fixtures/code-page";
import { closeKeyboard, openKeyboard } from "../../fixtures/keyboard";
import { openCode, waitForResult } from "./steps";
import { breakStorage } from "../../fixtures/storage";
import { scrollToEnd, coveredBy, hitsItself } from "../../fixtures/bottom-bar";
import {
  bottomBar,
  editorActiveLine,
  editorContent,
  editorHelpButton,
  editorPane,
  httpList,
  httpSeparator,
  editorLines,
  erDiagram,
  erTableName,
  helpPanel,
  httpHeader,
  httpRow,
  lastText,
  logRows,
  logViewTab,
  menuItems,
  noticeCount,
  paneFailure,
  paneLogTab,
  sqlTab,
  paneTabs,
  paneTerminalTab,
  panePreviewTab,
  resultCell,
  saveButton,
  failureToast,
  shownPaneContent,
  sqlContent,
  sqlResultTab,
  tableName,
  terminalKeys,
  textOnPage,
  toolbarMenu,
} from "../../selectors/code-page";

const PHONE = { width: 390, height: 844 };
/** 末尾の中身と帯の間の空きの上限（px）。余白を二重に足すと、帯の高さ（約 70px）の分だけ超える */
const MAX_GAP_PX = 40;
const LINES = Array.from({ length: 120 }, (_, index) => `// ${index + 1}`).join("\n");

const bar = (page: Page) => bottomBar(page, "playground-code-mobile-tabs");
const sqlBar = (page: Page) => bottomBar(page, "playground-code-sql-tabs");

/** 要素の下端が帯の上端より上にある。 */
const expectAboveBar = async (target: Locator, barElement: Locator) => {
  await expect.poll(() => coveredBy(target, barElement)).toBeLessThanOrEqual(0);
};

const openPhone = async (page: Page, query = "") => {
  await page.setViewportSize(PHONE);
  await openCode(page, query);
};

const openEditor = async (page: Page) => {
  await openPhone(page);
  await expect(editorContent(page)).toBeVisible();
  await expect(bar(page)).toBeVisible();
};

const fillEditor = async (page: Page) => {
  await editorContent(page).fill(LINES);
};

test.use({ hasTouch: true });

test("エディタの面は帯の後ろまで続き、帯の丸い角の外側は後ろの面に届く", async ({ page }) => {
  await openEditor(page);
  await fillEditor(page);

  const barBox = await bar(page).boundingBox();
  const paneBox = await editorPane(page).boundingBox();
  expect((paneBox?.y ?? 0) + (paneBox?.height ?? 0)).toBeGreaterThan(
    (barBox?.y ?? 0) + (barBox?.height ?? 0),
  );
  const pane = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x ?? 0, y ?? 0)?.closest("[data-pane]") !== null,
    [(barBox?.x ?? 0) + 2, (barBox?.y ?? 0) + 2],
  );
  expect(pane).toBe(true);
});

test("長いファイルを末尾まで送ると、最後の行が帯の上に出る", async ({ page }) => {
  await openEditor(page);
  await fillEditor(page);

  await scrollToEnd(editorContent(page));

  await expect(editorLines(page).last()).toHaveText("// 120");
  await expectAboveBar(editorLines(page).last(), bar(page));
});

test("文字を 200% にしても、最後の行が帯の上に出る", async ({ page }) => {
  await openEditor(page);
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  await fillEditor(page);

  await scrollToEnd(editorContent(page));

  await expect(editorLines(page).last()).toHaveText("// 120");
  await expectAboveBar(editorLines(page).last(), bar(page));
});

test("カーソルを下へ動かしても、画面の高さを縮めても、カーソルの行は帯の上に残る", async ({
  page,
}) => {
  await openEditor(page);
  await fillEditor(page);
  await editorContent(page).focus();
  await page.keyboard.press("ControlOrMeta+ArrowUp");
  await page.keyboard.press("ControlOrMeta+Home");
  for (let line = 0; line < 60; line += 1) await page.keyboard.press("ArrowDown");

  await expectAboveBar(editorActiveLine(page), bar(page));

  await page.setViewportSize({ width: PHONE.width, height: 520 });
  await expectAboveBar(editorActiveLine(page), bar(page));
});

test("プレビューとターミナルの面は、下端が帯に隠れない", async ({ page }) => {
  await openEditor(page);

  await panePreviewTab(page).tap();
  await expectAboveBar(shownPaneContent(page), bar(page));

  await paneTerminalTab(page).tap();
  await expectAboveBar(shownPaneContent(page), bar(page));
  await expectAboveBar(terminalKeys(page), bar(page));
});

test("起動に失敗したターミナルの知らせは、帯の上で終わり、末尾に帯の分の余白を足さない", async ({
  page,
}) => {
  await fakeRuntimeFlags(page, { __fakeBootFails: true });
  await openEditor(page);

  await paneTerminalTab(page).tap();
  const failure = paneFailure(page, "ターミナル");
  await expect(failure).toBeVisible();
  await expectAboveBar(failure, bar(page));
  await expect(failure).toHaveCSS("padding-bottom", "0px");
});

test("ログとコンソールとネットワークの長い中身を末尾まで送ると、最後の行が帯の上に出る", async ({
  page,
}) => {
  await fakeCommandOutput(page, Array.from({ length: 80 }, (_, i) => `out ${i + 1}\r\n`).join(""));
  await openEditor(page);
  await paneLogTab(page).tap();

  await expect(logRows(page).last()).toContainText("out 80");
  await scrollToEnd(logRows(page).last());
  await expectAboveBar(logRows(page).last(), bar(page));

  await logViewTab(page, /^コンソール/).tap();
  for (let index = 1; index <= 60; index += 1) await emitFakeConsole(page, "log", `row ${index}`);
  await expect(lastText(page, "row 60")).toBeAttached();
  await scrollToEnd(lastText(page, "row 60"));
  await expectAboveBar(lastText(page, "row 60"), bar(page));

  await logViewTab(page, /^ネットワーク/).tap();
  await driveFakeRuntime(page, 'emitHttp("/items/1", 60)');
  await httpRow(page, "/items/1").tap();
  await scrollToEnd(httpHeader(page, "x-header-59"));
  await expectAboveBar(httpHeader(page, "x-header-59"), bar(page));
});

test("SQL の結果、テーブルの一覧、ER 図の長い中身を末尾まで送ると、帯の上に出る", async ({
  page,
}) => {
  await openPhone(page, "?runtimes=sql");
  await sqlContent(page).fill(
    `${Array.from(
      { length: 12 },
      (_, i) => `create table t${i} (id int primary key, name text, note text);`,
    ).join("\n")}\nselect * from generate_series(1, 60) as n;`,
  );
  await page.keyboard.press("ControlOrMeta+Enter");

  await sqlResultTab(page).tap();
  await waitForResult(resultCell(page, "60").last());
  await scrollToEnd(resultCell(page, "60").last());
  await expectAboveBar(resultCell(page, "60").last(), sqlBar(page));

  await sqlTab(page, "テーブル").tap();
  await expect(tableName(page, "t11")).toBeAttached();
  await scrollToEnd(tableName(page, "t11"));
  await expectAboveBar(tableName(page, "t11"), sqlBar(page));

  await sqlTab(page, "ER 図").tap();
  await expect(erTableName(page, "t11")).toBeAttached();
  await scrollToEnd(erTableName(page, "t11"));
  await expectAboveBar(erDiagram(page), sqlBar(page));
});

test("「…」のメニューと「?」のヘルプは、帯に隠れず押せる", async ({ page }) => {
  await openEditor(page);

  await toolbarMenu(page).tap();
  await expect(menuItems(page).first()).toBeVisible();
  await expect
    .poll(async () =>
      (await Promise.all((await menuItems(page).all()).map(hitsItself))).every(Boolean),
    )
    .toBe(true);
  await page.keyboard.press("Escape");

  await editorHelpButton(page).tap();
  const panel = await helpPanel(page, editorHelpButton(page));
  await expect(panel).toBeVisible();
  await expect.poll(() => hitsItself(panel)).toBe(true);
  await expectAboveBar(panel, bar(page));
});

test("起動に失敗した「読み取り専用」の表示は、帯のすぐ上に出る", async ({ page }) => {
  await fakeRuntimeFlags(page, { __fakeBootFails: true });
  await openEditor(page);
  const status = textOnPage(page, "読み取り専用").last();

  await expect(status).toBeVisible();
  await expectAboveBar(status, bar(page));
  await expect.poll(() => coveredBy(status, bar(page))).toBeGreaterThan(-MAX_GAP_PX);
  await expect(editorContent(page)).not.toHaveCSS("padding-bottom", /^[4-9][0-9]/);
});

test("ネットワークの仕切りを最も下へ動かしても、仕切りは帯の上に残る", async ({ page }) => {
  await openEditor(page);
  // constraint: 高い画面では仕切りが最も下でも帯に届かないので、低い画面にする
  await page.setViewportSize({ width: PHONE.width, height: 520 });
  await paneLogTab(page).tap();
  await logViewTab(page, /^ネットワーク/).tap();
  await driveFakeRuntime(page, 'emitHttp("/items/1", 1)');

  await httpSeparator(page).press("End");

  await expectAboveBar(httpSeparator(page), bar(page));
});

test("縦に並ぶネットワークの一覧は、末尾の余白を足さない", async ({ page }) => {
  await openEditor(page);
  await paneLogTab(page).tap();
  await logViewTab(page, /^ネットワーク/).tap();

  await driveFakeRuntime(page, 'emitHttp("/items/1", 1)');
  await expect(httpList(page)).toHaveCSS("padding-bottom", "0px");
});

test("保存の失敗の知らせと「お知らせ」のボタンは、帯と重ならない", async ({ page }) => {
  await breakStorage(page, "put");
  await openEditor(page);
  await editorContent(page).focus();
  await page.keyboard.type("// a");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(saveButton(page)).toHaveAccessibleDescription("保存できませんでした");

  await expect(failureToast(page)).toBeVisible();
  await expectAboveBar(failureToast(page), bar(page));
  await expect(noticeCount(page)).toBeVisible();
  await expectAboveBar(noticeCount(page), bar(page));
});

test("文字を入力している間は帯が消え、本文の下に帯の分の余白が残らない", async ({ page }) => {
  await openEditor(page);
  const padding = () =>
    editorContent(page).evaluate((element) => getComputedStyle(element).paddingBottom);
  await expect.poll(async () => Number.parseFloat(await padding())).toBeGreaterThan(40);

  await editorContent(page).tap();
  await openKeyboard(page, 300);
  await expect(paneTabs(page)).toBeHidden();
  await expect.poll(async () => Number.parseFloat(await padding())).toBeLessThan(10);
  await closeKeyboard(page);
});

test("横向きとパソコンの幅では、帯の分の余白を足さない", async ({ page }) => {
  await openEditor(page);
  const padding = () =>
    editorContent(page).evaluate((element) => getComputedStyle(element).paddingBottom);

  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(async () => Number.parseFloat(await padding())).toBeLessThan(10);

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(async () => Number.parseFloat(await padding())).toBeLessThan(10);
});

test("強制カラーでは、帯に枠が付く", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await openEditor(page);

  await expect(bar(page)).toHaveCSS("border-top-width", "1px");
});
