import { expect, test, type Locator, type Page } from "@playwright/test";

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
import {
  articlePane,
  barPane,
  barSave,
  discardConfirm,
  discardDialog,
  sectionSwitch,
} from "../../selectors/article-body";
import {
  frameLog,
  framePanelTab,
  framePanelTabs,
  framePreview,
  frameRun,
  frameSave,
  frameSaveStatus,
  frameSqlResult,
  frameSqlRun,
  realFrame,
  realFrameElement,
} from "../../selectors/real-frame";
import { siteHeaderThemeItem, siteHeaderThemeReady } from "../../selectors/site-header";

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
      // constraint: 入力の直後の Escape は補完の取り消しに使われ、次の Tab が字下げになるので、2 回押す
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await page.keyboard.press("Tab");
      await expect(barSave(page)).toBeFocused();
      await page.keyboard.press("Enter");
    });
    await check(page, "ならば 保存される", async () => {
      await expect(frameSaveStatus(frame)).toContainText("保存済み");
    });
    await step(page, "もし 「記事」を押す", async () => {
      await tabTo(page, barPane(page, "article"));
      await page.keyboard.press("Enter");
    });
    await check(page, "ならば 本文へ戻る", async () => {
      await expect(barPane(page, "article")).toHaveAttribute("aria-pressed", "true");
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

  test("下のバーでペインを選ぶと枠の中が替わり、枠のタブと「保存」「実行」は出ないこと", async ({
    page,
    baseURL,
  }) => {
    await openArticle(page, baseURL ?? "");
    const frame = realFrame(page);
    await press(page, SERVER);
    await waitForEditor(page);
    await expect(barPane(page, "log")).toBeVisible();

    await pressBar(page, "log");
    await expect(frameLog(frame)).toBeVisible();
    await expect(editorContent(frame)).toBeHidden();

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
    await expect(frameSave(frame)).toBeHidden();
    await expect(frameRun(frame)).toBeHidden();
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
