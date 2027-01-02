import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  type Frame,
  type FrameLocator,
  type Locator,
  type Page,
  test,
} from "@playwright/test";

import {
  driveFakeRuntime,
  fakeInstallExitCode,
  fakeRelayPage,
  fakeRuntimeBackend,
  fakeRuntimeFlags,
  readFakeRuntime,
} from "../../fixtures/code-page";
import { openProjectFrame, serveProject } from "../../fixtures/connected";
import { closeKeyboard, expectLineInView, openKeyboard } from "../../fixtures/keyboard";
import { breakStorage } from "../../fixtures/storage";
import { swipe } from "../../fixtures/touch";
import {
  bootingNotice,
  editorActiveLine,
  editorContent,
  editorRegion,
  closeFileButton,
  editorSurface,
  firstFileTab,
  focused,
  focusedIn,
  focusedInput,
  headingInBand,
  keyBarButton,
  keyBarLabel,
  keyBarKeys,
  levelOneHeadings,
  logTab,
  newFileButton,
  panelTab,
  panePreviewTab,
  paneTabs,
  paneTab,
  paneSeparator,
  paneTerminalTab,
  previewUrl,
  restartMenuItem,
  resultCell,
  resultScroller,
  runButton,
  sampleOption,
  showLogButton,
  shownPane,
  sqlEditorTab,
  sqlResultTab,
  sqlSwitchTab,
  searchInput,
  statusWith,
  sqlCompletionList,
  sqlContent,
  sqlRunButton,
  terminalTextarea,
  toolbarMenu,
  treeItem,
  articleField,
  articleFrameElement,
} from "../../selectors/code-page";
import { openCode, waitForResult } from "./steps";

const KEYBOARD = 300;

const keyBar = (page: Page | FrameLocator) => page.getByTestId("playground-code-key-bar");
const key = (page: Page | FrameLocator, name: string) => keyBarButton(keyBar(page), name);
const rightEnd = (page: Page | FrameLocator) => [
  keyBar(page).getByTestId("playground-code-save"),
  keyBar(page).getByTestId("playground-code-key-run"),
  keyBar(page).getByTestId("playground-code-key-dismiss"),
];

const boxOf = async (target: Locator) => {
  const box = await target.boundingBox();
  if (!box) throw new Error("要素が出ていない");
  return box;
};

const SQL = "SELECT 766 AS answer;";
const SERVER_FAILED = "サーバーが起動せずに終わりました";
const BOOTING = "Node の実行環境を起動しています";

const runStarted = (page: Page | FrameLocator) => page.getByTestId("playground-code-run-started");
const runFailed = (page: Page | FrameLocator) => page.getByTestId("playground-code-run-failed");
const keyRun = (page: Page | FrameLocator) => keyBar(page).getByTestId("playground-code-key-run");

const startCount = async (page: Page | Frame) => (await readFakeRuntime(page)).starts.length;

/** press で始めた実行の起動のコマンドが始まるのを待ち、失敗で終わらせる */
async function failAfter(page: Page | Frame, press: () => Promise<void>) {
  const before = await startCount(page);
  await press();
  await expect.poll(() => startCount(page)).toBeGreaterThan(before);
  await driveFakeRuntime(page, "exitCommand(1)");
}

/** 記事と接続した Node の教材の枠で、コードの入力欄を入力中にする */
async function typeCodeInArticle(page: Page, baseURL: string, controlsPanes: boolean) {
  await fakeRuntimeBackend(page);
  const article = await openProjectFrame(page, baseURL, "node");
  const { frame, send } = article;
  await send({ type: "connect", version: 1, controlsPanes });
  const startTypingInFrame = async () => {
    // constraint: 入力欄を押すと実行環境の起動が始まる。起動の前に「実行」を押せるよう、押さずにフォーカスを移す
    await editorContent(frame).focus();
    await send({ type: "set-typing", version: 1, typing: true, hideFileTabs: false });
    await expect(keyBar(frame)).toBeVisible();
  };
  /** 入力中を終えて下のパネルの name のタブに替え、入力中に戻す */
  const switchPanel = async (name: string) => {
    await send({ type: "set-typing", version: 1, typing: false, hideFileTabs: false });
    await expect(keyBar(frame)).toBeHidden();
    await panelTab(frame, name).click();
    await expect(panelTab(frame, name)).toHaveAttribute("aria-selected", "true");
    await startTypingInFrame();
  };
  await startTypingInFrame();
  const inner = page.frames().find((candidate) => candidate.parentFrame() !== null);
  if (!inner) throw new Error("記事の枠が無い");
  return { ...article, inner, switchPanel };
}

/** 記事と接続した DB を使う教材の枠で、SQL の欄に書いて入力中にする */
async function typeSqlInArticle(page: Page, baseURL: string) {
  await fakeRuntimeBackend(page);
  const article = await openProjectFrame(page, baseURL, "node-db");
  const { frame, send } = article;
  await expect(editorContent(frame)).toBeVisible();
  await send({ type: "connect", version: 1, controlsPanes: true });
  await send({ type: "show-pane", version: 1, pane: "sql", focus: true });
  await sqlContent(frame).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(SQL);
  // constraint: 補完の一覧が残ると、次の Esc は一覧を閉じるだけになる
  await expect(sqlCompletionList(frame)).toBeHidden();
  await send({ type: "set-typing", version: 1, typing: true, hideFileTabs: false });
  await expect(keyBar(frame)).toBeVisible();
  return article;
}

/** 記事と接続した SQL だけの教材の枠で、SQL の欄にフォーカスを置いて入力中にする */
async function typeInSqlOnlyArticle(page: Page, baseURL: string) {
  await fakeRuntimeBackend(page);
  const article = await openProjectFrame(page, baseURL, "sql");
  const { frame, send } = article;
  await send({ type: "connect", version: 1, controlsPanes: false });
  await sqlContent(frame).focus();
  await send({ type: "set-typing", version: 1, typing: true, hideFileTabs: false });
  await expect(keyBar(frame)).toBeVisible();
  return article;
}

/** 単独の SQL の画面で、SQL を書いてキーボードを出す */
async function typeSql(page: Page) {
  await openCode(page, "?runtimes=sql");
  await sqlContent(page).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(SQL);
  // constraint: 補完の一覧が残ると、次の Esc は一覧を閉じるだけになる
  await expect(sqlCompletionList(page)).toBeHidden();
  await openKeyboard(page, KEYBOARD);
  await expect(keyBar(page)).toBeVisible();
}

/** 入力欄で Esc の後に Tab を押し、列の先頭のキーに着く */
async function tabToBar(page: Page, scope: Page | FrameLocator) {
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  await expect(key(scope, "Tab")).toBeFocused();
}

/** 列の中で、target に着くまで Tab で移る */
async function tabUntil(page: Page, target: Locator) {
  for (let step = 0; step < 25; step += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

/** 入力欄から Esc と Tab で列に着き、target まで Tab で移って Enter で押す */
async function pressByKeyboard(page: Page, scope: Page | FrameLocator, target: Locator) {
  await tabToBar(page, scope);
  await tabUntil(page, target);
  await page.keyboard.press("Enter");
}

/** 列が消え、name の面の全体にフォーカスがあり、次の Tab がその面の中に移る */
async function expectPaneFocused(page: Page, scope: Page | FrameLocator, name: string) {
  const pane = shownPane(scope);
  await expect(keyBar(scope)).toBeHidden();
  await expect(pane).toHaveAttribute("data-pane", name);
  await expect(pane).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(focusedIn(pane)).toHaveCount(1);
}

/** Shift+Tab を input に着くまで続けて押し、通った要素の data-testid を返す */
async function shiftTabUntil(page: Page, scope: FrameLocator, input: Locator) {
  const passed: string[] = [];
  for (let step = 0; step < 20; step += 1) {
    await page.keyboard.press("Shift+Tab");
    await expect(focused(scope)).toHaveCount(1);
    if (await input.evaluate((element) => element === document.activeElement)) return passed;
    passed.push(
      await focused(scope).evaluate((element: HTMLElement) => {
        const result = element.closest('[data-testid="playground-code-sql-result"]');
        return element === result?.querySelector("table")?.parentElement
          ? "result-scroller"
          : (element.dataset["testid"] ?? element.tagName);
      }),
    );
  }
  return passed;
}

/** エディタの末尾に空の行を足して、キーボードを出す */
async function startTyping(page: Page, height = KEYBOARD) {
  await editorContent(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await openKeyboard(page, height);
  await expect(keyBar(page)).toBeVisible();
}

/** キーの列が、キーボードを除いた領域の下端に接し、キーと右端の 3 つが 1 段に並ぶ */
async function expectOneRow(page: Page, bottom: number) {
  await expect(async () => {
    const bar = await boxOf(keyBar(page));
    expect(Math.abs(bar.y + bar.height - bottom)).toBeLessThanOrEqual(1);
    const boxes = await Promise.all([key(page, "Tab"), ...rightEnd(page)].map(boxOf));
    const centers = boxes.map((box) => box.y + box.height / 2);
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(1);
  }).toPass();
}

/** Toast が、入力中の行に重ならず、キーの列より上にある */
const expectClearOfInput = (toast: Locator, line: Locator, bar: Locator) =>
  expect(async () => {
    const [box, row, keys] = await Promise.all([boxOf(toast), boxOf(line), boxOf(bar)]);
    expect(box.y + box.height <= row.y || box.y >= row.y + row.height).toBe(true);
    expect(box.y + box.height).toBeLessThanOrEqual(keys.y);
  }).toPass();

test.describe("エディタのキーの列（390×664）", () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test("入力中だけ、キーボードのすぐ上に 1 段で並び、「保存」はキーの列だけに出ること", async ({
    page,
  }) => {
    await openCode(page);
    await editorContent(page).click();
    await expect(keyBar(page)).toBeHidden();
    await openKeyboard(page, KEYBOARD);
    await expectOneRow(page, 664 - KEYBOARD);
    await expect(page.getByTestId("playground-code-save")).toHaveCount(1);
    await expect(keyBar(page).getByTestId("playground-code-save")).toBeVisible();
    await expect(page.getByTestId("playground-code-run")).toBeHidden();
    // constraint: 帯の「保存」と同じ丸い形にする
    await expect(keyBar(page).getByTestId("playground-code-save")).toHaveCSS(
      "border-radius",
      "9999px",
    );
  });

  test("「保存」と「実行」は印だけを見せ、名前を残すこと", async ({ page }) => {
    await openCode(page);
    await startTyping(page);
    for (const name of ["保存", "実行"]) {
      const button = key(page, name);
      await expect(button).toBeVisible();
      expect((await boxOf(keyBarLabel(button, name))).width).toBeLessThanOrEqual(1);
      expect((await boxOf(button)).width).toBeLessThanOrEqual(32);
    }
    await expectOneRow(page, 664 - KEYBOARD);
  });

  test("キーを押すと書き込みとカーソルの移動と取り消しができ、フォーカスが残ること", async ({
    page,
  }) => {
    await openCode(page);
    await startTyping(page);
    await key(page, "(").click();
    await expect(editorActiveLine(page)).toHaveText("()");
    await key(page, ")").click();
    await expect(editorActiveLine(page)).toHaveText("()");
    await key(page, ";").click();
    await expect(editorActiveLine(page)).toHaveText("();");
    await key(page, "左の矢印").click();
    await key(page, "_").click();
    await expect(editorActiveLine(page)).toHaveText("()_;");
    await key(page, "右の矢印").click();
    await key(page, "=").click();
    await expect(editorActiveLine(page)).toHaveText("()_;=");
    await key(page, "取り消す").click();
    await expect(editorActiveLine(page)).toHaveText("()_;");
    await key(page, "Tab").click();
    await expect(editorActiveLine(page)).toHaveText(/^\s+\(\)_;$/);
    await expect(editorContent(page)).toBeFocused();
  });

  test("上と下の矢印でカーソルの行が替わり、見えること", async ({ page }) => {
    await openCode(page);
    await editorContent(page).click();
    await page.keyboard.press("ControlOrMeta+End");
    for (let line = 0; line < 40; line += 1) await page.keyboard.press("Enter");
    await page.keyboard.type("last");
    await openKeyboard(page, KEYBOARD);
    const visible = () =>
      expectLineInView(editorActiveLine(page), editorSurface(page), {
        top: 0,
        bottom: 664 - KEYBOARD,
      });
    await visible();
    for (let line = 0; line < 20; line += 1) await key(page, "上の矢印").click();
    await expect(editorActiveLine(page)).not.toHaveText("last");
    await visible();
    for (let line = 0; line < 20; line += 1) await key(page, "下の矢印").click();
    await expect(editorActiveLine(page)).toHaveText("last");
    await visible();
  });

  test("日本語の変換中は、キーを押しても文字が変わらないこと", async ({ page }) => {
    await openCode(page);
    await startTyping(page);
    const session = await page.context().newCDPSession(page);
    await session.send("Input.imeSetComposition", {
      text: "にほん",
      selectionStart: 3,
      selectionEnd: 3,
    });
    await expect(editorActiveLine(page)).toHaveText("にほん");
    for (const name of ["(", "左の矢印", "取り消す", "Tab"]) await key(page, name).click();
    await expect(editorActiveLine(page)).toHaveText("にほん");
    await expect(editorContent(page)).toBeFocused();
  });

  test("「保存」はキーボードを出したまま保存し、Toast はキーの列とカーソルの行に重ならないこと", async ({
    page,
  }) => {
    await openCode(page);
    await startTyping(page);
    await key(page, ";").click();
    await keyBar(page).getByTestId("playground-code-save").click();
    const toast = page.getByTestId("playground-code-save-toast");
    await expect(toast).toContainText("保存しました");
    await expect(statusWith(page, "保存しました")).toHaveCount(1);
    await expect(editorContent(page)).toBeFocused();
    await expect(keyBar(page)).toBeVisible();
    await expect(async () => {
      const toastBox = await boxOf(page.getByTestId("playground-code-toast"));
      for (const target of [keyBar(page), editorActiveLine(page)]) {
        const box = await boxOf(target);
        const overlaps = toastBox.y < box.y + box.height && toastBox.y + toastBox.height > box.y;
        expect(overlaps).toBe(false);
      }
    }).toPass();
  });

  test("「キーボードを閉じる」でキーの列が消え、「実行」と「保存」がふだんの置き場に戻ること", async ({
    page,
  }) => {
    await openCode(page);
    await startTyping(page);
    await key(page, "キーボードを閉じる").click();
    await closeKeyboard(page);
    await expect(keyBar(page)).toBeHidden();
    await expect(editorContent(page)).not.toBeFocused();
    await expect(page.getByTestId("playground-code-run")).toBeVisible();
    await expect(page.getByTestId("playground-code-save")).toBeVisible();
  });

  test("キーの列を選んでいる間は、キーボードが閉じても残り、「お知らせ」が重ならないこと", async ({
    page,
  }) => {
    await breakStorage(page, "put");
    await openCode(page);
    await startTyping(page);
    await key(page, ";").focus();
    await closeKeyboard(page);
    await expect(keyBar(page)).toBeVisible();
    await expect(paneTabs(page)).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(editorActiveLine(page)).toHaveText(";");
    await expect(key(page, ";")).toBeFocused();
    const notices = page.getByTestId("playground-code-notice-count");
    await expect(notices).toBeVisible();
    const button = await boxOf(notices);
    const bar = await boxOf(keyBar(page));
    expect(button.y + button.height <= bar.y || button.y >= bar.y + bar.height).toBe(true);
    await editorContent(page).focus();
    await expect(keyBar(page)).toBeHidden();
  });

  test("ターミナルと、検索、ファイル名の欄では、キーの列を出さないこと", async ({ page }) => {
    await openCode(page);
    await startTyping(page);
    await page.keyboard.press("ControlOrMeta+f");
    await expect(searchInput(page)).toBeFocused();
    await expect(keyBar(page)).toBeHidden();
    await page.keyboard.press("Escape");
    await closeKeyboard(page);

    await page.getByTestId("playground-code-file-picker").click();
    await newFileButton(page).click();
    await openKeyboard(page, KEYBOARD);
    await expect(focusedInput(page)).toBeVisible();
    await expect(keyBar(page)).toBeHidden();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await closeKeyboard(page);

    await paneTerminalTab(page).click();
    await terminalTextarea(page).focus();
    await openKeyboard(page, KEYBOARD);
    await expect(terminalTextarea(page)).toBeFocused();
    await expect(keyBar(page)).toBeHidden();
  });

  test("axe の違反が無いこと", async ({ page }) => {
    await openCode(page);
    await startTyping(page);
    expect((await new AxeBuilder({ page }).analyze()).violations).toStrictEqual([]);
  });

  test("DB を使う教材の SQL の欄では、「実行」が書いている SQL を実行すること", async ({
    page,
    baseURL,
  }) => {
    const { frame } = await typeSqlInArticle(page, baseURL ?? "");
    await expect(keyBar(frame).getByTestId("playground-code-save")).toBeVisible();
    await keyBar(frame).getByTestId("playground-code-key-run").click();
    // constraint: DB の準備は最初の実行で待つので、CI では結果が出るまでに expect の既定の 5 秒を超える
    await waitForResult(resultCell(frame, "766"));
    await expect(sqlContent(frame)).toBeFocused();
  });

  test("「実行」の開始と失敗の Toast が、入力中の行とキーの列に重ならないこと", async ({
    page,
  }) => {
    await openCode(page);
    await startTyping(page);
    await keyBar(page).getByTestId("playground-code-key-run").click();
    const started = page.getByTestId("playground-code-run-started");
    await expectClearOfInput(started, editorActiveLine(page), keyBar(page));
    await driveFakeRuntime(page, "exitCommand(1)");
    const failed = page.getByTestId("playground-code-run-failed");
    await expectClearOfInput(failed, editorActiveLine(page), keyBar(page));
    await expect(editorContent(page)).toBeFocused();
    await showLogButton(failed).click();
    await expect(shownPane(page)).toHaveAttribute("data-pane", "log");
    await expect(failed).toBeHidden();
    await expect(shownPane(page)).toBeFocused();
  });

  test("キーの列の「実行」が失敗した後に、ヘッダーの「実行」が失敗しても、失敗の Toast を出さないこと", async ({
    page,
  }) => {
    await openCode(page);
    await startTyping(page);
    await failAfter(page, () => keyRun(page).click());
    await expect(runFailed(page)).toBeVisible();
    await key(page, "キーボードを閉じる").click();
    await closeKeyboard(page);
    await panePreviewTab(page).click();
    await failAfter(page, () => runButton(page).click());
    await expect(bootingNotice(page)).toContainText(SERVER_FAILED);
    await expect(statusWith(page, SERVER_FAILED)).toHaveCount(1);
    await expect(runFailed(page)).toBeHidden();
  });

  test("キーの列の「実行」が失敗した後に別のサーバーの画面が出ると、失敗の Toast を消し、題を読み直さないこと", async ({
    page,
  }) => {
    await fakeRelayPage(page);
    await openCode(page);
    await startTyping(page);
    await failAfter(page, () => keyRun(page).click());
    await expect(runFailed(page)).toBeVisible();
    await driveFakeRuntime(page, "openPort(3000)");
    await expect.poll(() => page.evaluate<number>("window.__fakeRelays.length")).toBeGreaterThan(0);
    await driveFakeRuntime(page, "showScreen()");
    await expect(previewUrl(page)).toHaveValue(/^localhost:3000/u);
    await expect(runFailed(page)).toBeHidden();
    await expect(statusWith(page, SERVER_FAILED)).toHaveCount(0);
  });

  test("npm install に失敗したときは、失敗の Toast を出すこと", async ({ page, baseURL }) => {
    await fakeInstallExitCode(page, 1);
    const { frame } = await typeCodeInArticle(page, baseURL ?? "", true);
    await keyRun(frame).click();
    await expect(frame.getByTestId("playground-code-toast")).toContainText(
      "npm install が失敗しました",
    );
  });

  test("npm install の失敗の後に起動し直すと、起動中の題を読み上げること", async ({
    page,
    baseURL,
  }) => {
    await fakeInstallExitCode(page, 1);
    const { frame, send, inner } = await typeCodeInArticle(page, baseURL ?? "", true);
    await keyRun(frame).click();
    await expect.poll(() => startCount(inner)).toBeGreaterThan(0);
    await expect(keyRun(frame)).toBeDisabled();
    await send({ type: "set-typing", version: 1, typing: false, hideFileTabs: false });
    await inner.evaluate("window.__fakeInstallHangs = true");
    await toolbarMenu(frame).click();
    await restartMenuItem(frame).click();
    await expect(statusWith(frame, BOOTING)).toHaveCount(1);
  });

  test("実行環境を起動できないときは、失敗の Toast を出すこと", async ({ page, baseURL }) => {
    await fakeRuntimeFlags(page, { __fakeBootFails: true });
    const { frame } = await typeCodeInArticle(page, baseURL ?? "", true);
    await keyRun(frame).click();
    await expect(runFailed(frame)).toContainText("実行環境を起動できませんでした");
  });

  test("単独の SQL の画面にも同じキーの列が出て、「実行」で結果に切り替わると消えること", async ({
    page,
  }) => {
    await typeSql(page);
    await expectOneRow(page, 664 - KEYBOARD);
    expect((await new AxeBuilder({ page }).analyze()).violations).toStrictEqual([]);
    await keyBar(page).getByTestId("playground-code-key-run").click();
    await waitForResult(resultCell(page, "766"));
    await expect(sqlContent(page)).toBeHidden();
    await expect(keyBar(page)).toBeHidden();
  });

  test("コードの欄では、Esc の後の Tab で列の先頭のキーに着き、Esc が無い Tab は字下げすること", async ({
    page,
  }) => {
    await openCode(page);
    await startTyping(page);
    await page.keyboard.press("Tab");
    await expect(editorContent(page)).toBeFocused();
    await expect(editorActiveLine(page)).toHaveText(/^\s+$/);
    await tabToBar(page, page);
  });

  test("単独の SQL の画面でも、Esc の後の Tab で列の先頭のキーに着くこと", async ({ page }) => {
    await typeSql(page);
    await tabToBar(page, page);
  });

  test("DB を使う教材の SQL の欄では、Tab で列に着き、Shift+Tab で「SQL を実行」と入力欄に戻れること", async ({
    page,
    baseURL,
  }) => {
    const { frame } = await typeSqlInArticle(page, baseURL ?? "");
    await tabToBar(page, frame);
    await page.keyboard.press("Shift+Tab");
    await expect(keyBar(frame)).toBeHidden();
    await expect(focused(frame)).toHaveCount(1);
    await sqlContent(frame).focus();
    await tabToBar(page, frame);
    const before = await shiftTabUntil(page, frame, sqlContent(frame));
    expect(before).toContain("playground-code-sql-run");
    await expect(sqlContent(frame)).toBeFocused();

    await keyBar(frame).getByTestId("playground-code-key-run").click();
    await waitForResult(resultCell(frame, "766"));
    await tabToBar(page, frame);
    const after = await shiftTabUntil(page, frame, sqlContent(frame));
    expect(after).toContain("result-scroller");
    expect(after).toContain("playground-code-sql-run");
    await expect(resultScroller(frame)).toBeVisible();
    await expect(sqlContent(frame)).toBeFocused();
  });

  test("列の「実行」を Enter で押して結果に切り替わると列が消え、「エディタ」に戻っても出ないこと", async ({
    page,
  }) => {
    await typeSql(page);
    await tabToBar(page, page);
    await keyBar(page).getByTestId("playground-code-key-run").focus();
    await page.keyboard.press("Enter");
    await waitForResult(resultCell(page, "766"));
    await expect(keyBar(page)).toBeHidden();
    await closeKeyboard(page);
    await sqlEditorTab(page).click();
    await expect(sqlContent(page)).toBeVisible();
    await expect(keyBar(page)).toBeHidden();
  });

  test("Ctrl+Enter で結果に切り替わると、列が消えること", async ({ page }) => {
    await typeSql(page);
    await page.keyboard.press("ControlOrMeta+Enter");
    await waitForResult(resultCell(page, "766"));
    await expect(keyBar(page)).toBeHidden();
  });

  test("コードの欄で「キーボードを閉じる」を Enter で押すと、コードの面の全体にフォーカスが移ること", async ({
    page,
  }) => {
    await openCode(page);
    await startTyping(page);
    await pressByKeyboard(page, page, keyBar(page).getByTestId("playground-code-key-dismiss"));
    await closeKeyboard(page);
    await expectPaneFocused(page, page, "editor");
  });

  test("単独の SQL の画面で「キーボードを閉じる」を Enter で押すと、入力の面の全体にフォーカスが移ること", async ({
    page,
  }) => {
    await typeSql(page);
    await pressByKeyboard(page, page, keyBar(page).getByTestId("playground-code-key-dismiss"));
    await closeKeyboard(page);
    await expectPaneFocused(page, page, "input");
  });

  test("DB を使う教材の SQL の欄で「キーボードを閉じる」を Enter で押すと、SQL の面の全体にフォーカスが移ること", async ({
    page,
    baseURL,
  }) => {
    const { frame, send } = await typeSqlInArticle(page, baseURL ?? "");
    await pressByKeyboard(page, frame, keyBar(frame).getByTestId("playground-code-key-dismiss"));
    await send({ type: "set-typing", version: 1, typing: false, hideFileTabs: false });
    await expectPaneFocused(page, frame, "sql");
  });

  test("単独の SQL の画面で列の「実行」を Enter で押すと、「結果」の面の全体にフォーカスが移ること", async ({
    page,
  }) => {
    await typeSql(page);
    await pressByKeyboard(page, page, keyBar(page).getByTestId("playground-code-key-run"));
    await waitForResult(resultCell(page, "766"));
    await closeKeyboard(page);
    await expectPaneFocused(page, page, "result");
  });

  for (const [name, path, openTab] of [
    ["結果", "?runtimes=sql", sqlResultTab],
    ["プレビュー", "", panePreviewTab],
  ] as const) {
    test(`「${name}」の面の空いた所を押して矢印キーを押しても、面はフォーカスを受けないこと`, async ({
      page,
    }) => {
      await openCode(page, path);
      await openTab(page).click();
      const box = await boxOf(shownPane(page));
      await page.mouse.click(box.x + box.width / 2, box.y + box.height - 12);
      await page.keyboard.press("ArrowDown");
      await expect(focused(page)).toHaveCount(0);
    });
  }

  test("隠れた入力欄は、キーを押しても書き換えないこと", async ({ page }) => {
    await typeSql(page);
    await key(page, ";").evaluate((button: HTMLElement) => {
      const input = document.querySelector<HTMLElement>(
        '[data-testid="playground-code-sql-query"]',
      );
      if (!input) return;
      input.style.display = "none";
      button.click();
      input.style.display = "";
    });
    await expect(sqlContent(page)).toHaveText(SQL);
  });

  test("列を選んでいる間にファイルを閉じると、列が消えること", async ({ page }) => {
    await openCode(page);
    await startTyping(page);
    await key(page, ";").focus();
    await closeFileButton(page, "index.ts").evaluate((button: HTMLElement) => button.click());
    await expect(keyBar(page)).toBeHidden();
  });

  test("別のアプリへ移って戻っても列が残り、戻った先が列でも入力欄でもなければ消えること", async ({
    page,
  }) => {
    await openCode(page);
    await startTyping(page);
    await key(page, ";").focus();
    const leave = () =>
      key(page, ";").evaluate((button) => {
        Object.defineProperty(document, "hasFocus", { configurable: true, value: () => false });
        button.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
      });
    const comeBack = () =>
      page.evaluate(() => {
        Reflect.deleteProperty(document, "hasFocus");
        window.dispatchEvent(new Event("focus"));
      });
    await leave();
    await expect(keyBar(page)).toBeVisible();
    await comeBack();
    await expect(keyBar(page)).toBeVisible();
    await expect(key(page, ";")).toBeFocused();
    await leave();
    await key(page, ";").evaluate((button: HTMLElement) => button.blur());
    await expect(keyBar(page)).toBeVisible();
    await comeBack();
    await expect(keyBar(page)).toBeHidden();
  });

  test("記事の枠では、列を選んだまま親の記事へ移ると、列が消えること", async ({
    page,
    baseURL,
  }) => {
    const { frame } = await typeSqlInArticle(page, baseURL ?? "");
    await key(frame, ";").focus();
    await expect(keyBar(frame)).toBeVisible();
    // constraint: 枠が画面の全体を占めるので、親の記事に重ねて置いた入力欄を、実際に押して移る
    await page.evaluate(() => {
      const field = document.body.appendChild(document.createElement("input"));
      field.setAttribute("aria-label", "記事の欄");
      field.style.cssText = "position:fixed;top:0;left:0";
    });
    await articleField(page).click();
    await expect(keyBar(frame)).toBeHidden();
  });

  for (const [name, message] of [
    ["記事の「実行」", { type: "run", version: 1 }],
    [
      "記事のバーのペインの切り替え",
      { type: "show-pane", version: 1, pane: "preview", focus: false },
    ],
  ] as const) {
    test(`SQL だけの教材の枠では、${name}で入力欄が隠れると列が消えること`, async ({
      page,
      baseURL,
    }) => {
      const { frame, send } = await openProjectFrame(page, baseURL ?? "", "sql");
      await send({ type: "connect", version: 1, controlsPanes: true });
      await sqlContent(frame).click();
      await send({ type: "set-typing", version: 1, typing: true, hideFileTabs: false });
      await key(frame, ";").focus();
      await expect(keyBar(frame)).toBeVisible();
      await send(message);
      await expect(sqlContent(frame)).toBeHidden();
      await expect(keyBar(frame)).toBeHidden();
      await send({ type: "show-pane", version: 1, pane: "editor", focus: false });
      await expect(sqlContent(frame)).toBeVisible();
      await expect(keyBar(frame)).toBeHidden();
    });
  }

  test("Node の画面の「SQL の切り替え」で入力欄が隠れると、列が消えること", async ({
    page,
    baseURL,
  }) => {
    const { frame } = await typeSqlInArticle(page, baseURL ?? "");
    await key(frame, ";").focus();
    await sqlSwitchTab(frame, "テーブル").evaluate((tab: HTMLElement) => tab.click());
    await expect(sqlContent(frame)).toBeHidden();
    await expect(keyBar(frame)).toBeHidden();
  });

  test("教材を切り替えると、列が消えること", async ({ page }) => {
    await openCode(page);
    await startTyping(page);
    await key(page, ";").focus();
    await closeKeyboard(page);
    await page.getByTestId("playground-code-sample-menu").click();
    await sampleOption(page, 1).click();
    await expect(keyBar(page)).toBeHidden();
  });

  test("記事と接続した枠では、入力中の知らせで出て、閉じるとふだんの置き場に戻ること", async ({
    page,
    baseURL,
  }) => {
    await fakeRuntimeBackend(page);
    const { frame, send } = await openProjectFrame(page, baseURL ?? "", "node");
    await expect(editorContent(frame)).toBeVisible();
    await send({ type: "connect", version: 1, controlsPanes: true });
    await send({ type: "place-actions", version: 1, inFrame: true, request: 1 });
    await editorContent(frame).click();
    await expect(keyBar(frame)).toBeHidden();
    await send({ type: "set-typing", version: 1, typing: true, hideFileTabs: false });
    await expect(keyBar(frame)).toBeVisible();
    await expect(frame.getByTestId("playground-code-save")).toHaveCount(1);
    await key(frame, "キーボードを閉じる").click();
    await send({ type: "set-typing", version: 1, typing: false, hideFileTabs: false });
    await expect(keyBar(frame)).toBeHidden();
    await expect(frame.getByTestId("playground-code-run")).toBeVisible();
    await expect(frame.getByTestId("playground-code-save")).toBeVisible();
  });
});

for (const forcedColors of ["none", "active"] as const) {
  test.describe(`幅 320px のキーの列（forced-colors: ${forcedColors}）`, () => {
    test.use({
      viewport: { width: 320, height: 568 },
      contextOptions: { forcedColors },
      hasTouch: true,
    });

    test("どのキーも 44×44px 以上で、右端の 3 つがはみ出さず重ならないこと", async ({
      page,
    }, info) => {
      await openCode(page);
      await startTyping(page, 260);
      const sizes: string[] = [];
      for (const button of await keyBarKeys(keyBar(page)).all()) {
        const box = await boxOf(button);
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
        sizes.push(`キー ${box.width}×${box.height}`);
      }
      // constraint: 押せる範囲は ::after で見た目の外へ広がるので、中心から上下左右 21px の点が当たるかで測る。44×44px の範囲が重ならないことは、中心の間隔で確かめる
      let last = -44;
      let right = 0;
      for (const button of rightEnd(page)) {
        const box = await boxOf(button);
        const center = box.x + box.width / 2;
        sizes.push(`右端 中心 x=${center} 見た目 ${box.width}×${box.height}`);
        expect(center - last).toBeGreaterThanOrEqual(44);
        last = center;
        right = center + 22;
        const hits = await button.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          const x = rect.x + rect.width / 2;
          const y = rect.y + rect.height / 2;
          return [
            [x - 21, y],
            [x + 21, y],
            [x, y - 21],
            [x, y + 21],
          ].map(([px, py]) => element.contains(document.elementFromPoint(px ?? 0, py ?? 0)));
        });
        expect(hits).toStrictEqual([true, true, true, true]);
      }
      expect(right).toBeLessThanOrEqual(320);
      info.annotations.push({ type: "size", description: sizes.join(", ") });
    });
  });
}

for (const [width, height] of [
  [844, 340],
  [734, 330],
] as const) {
  test.describe(`低い横向きのキーの列（${width}×${height}）`, () => {
    test.use({ viewport: { width, height } });

    test("同じ 1 段が、キーボードのすぐ上に並ぶこと", async ({ page }) => {
      await openCode(page);
      await startTyping(page, 160);
      await expectOneRow(page, height - 160);
    });
  });
}

for (const path of ["/code/", "/code/?runtimes=sql"]) {
  test.describe(`入力中の題（${path}）`, () => {
    test.use({ viewport: { width: 390, height: 664 } });

    test("帯を隠す間も見えない h1 が 1 つだけあり、閉じると帯の中の h1 に戻ること", async ({
      page,
    }) => {
      await openCode(page, path.replace("/code/", ""));
      const heading = page.getByTestId("playground-code-heading");
      const inBand = headingInBand(page);
      await expect(inBand).toHaveCount(1);
      const content = path.includes("sql") ? sqlContent(page) : editorContent(page);
      await content.click();
      await openKeyboard(page, KEYBOARD);
      await expect(keyBar(page)).toBeVisible();
      await expect(heading).toHaveCount(1);
      await expect(inBand).toHaveCount(0);
      await expect(levelOneHeadings(page)).toHaveCount(1);
      expect((await boxOf(heading)).width).toBeLessThanOrEqual(1);
      await closeKeyboard(page);
      await expect(inBand).toHaveCount(1);
      await expect(heading).toHaveCount(1);
    });
  });
}

test.describe("幅 1024px、高さ 768px", () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test("キーの列を出さず、「保存」と「実行」がふだんの置き場に残ること", async ({ page }) => {
    await openCode(page);
    await editorContent(page).click();
    await openKeyboard(page, KEYBOARD);
    await expect(keyBar(page)).toBeHidden();
    await expect(page.getByTestId("playground-code-run")).toBeVisible();
    await expect(page.getByTestId("playground-code-save")).toBeVisible();
  });
});

for (const { name, content, start, separator } of [
  {
    name: "コード",
    content: editorContent,
    start: (page: Page) => openCode(page).then(() => startTyping(page)),
    separator: "エディタとプレビューの幅",
  },
  {
    name: "SQL",
    content: sqlContent,
    start: typeSql,
    separator: "エディタと結果の高さ",
  },
]) {
  test.describe(`${name}の単独の画面を 390×664 から 1024×768 に広げる`, () => {
    test.use({ viewport: { width: 390, height: 664 } });

    const widen = async (page: Page) => {
      await page.setViewportSize({ width: 1024, height: 768 });
      await expect(keyBar(page)).toBeHidden();
    };

    for (const [button, target] of [
      ["キー", (page: Page) => key(page, ";")],
      ["「実行」", (page: Page) => keyBar(page).getByTestId("playground-code-key-run")],
    ] as const) {
      test(`列の${button}を選んでいれば入力欄に移り、Esc と Tab で次の操作に移ること`, async ({
        page,
      }) => {
        await start(page);
        await target(page).focus();
        await expect(target(page)).toBeFocused();
        await widen(page);
        await expect(content(page)).toBeFocused();
        await page.keyboard.press("Escape");
        await page.keyboard.press("Tab");
        await expect(paneSeparator(page, separator)).toBeFocused();
      });
    }

    test("列を選んでいなければ、入力欄のフォーカスが変わらないこと", async ({ page }) => {
      await start(page);
      await expect(content(page)).toBeFocused();
      await widen(page);
      await expect(content(page)).toBeFocused();
    });
  });
}

/** DB を使う教材の単独の画面でファイルのタブを閉じ、SQL の入力欄を押してキーボードを出す */
async function openSqlWithoutFile(page: Page) {
  await fakeRuntimeBackend(page);
  await page.goto(await serveProject(page, "node-db"));
  await closeFileButton(page, "index.js").click();
  await paneTab(page, "SQL").click();
  await sqlContent(page).click();
  await openKeyboard(page, KEYBOARD);
}

/** 幅を広げ、入力欄が両方とも見えず、エディタの領域の全体にフォーカスがあることを確かめる */
async function widenWithoutInputs(page: Page) {
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(keyBar(page)).toBeHidden();
  await expect(sqlContent(page)).toBeHidden();
  await expect(editorContent(page)).toBeHidden();
  await expect(editorRegion(page)).toBeFocused();
  await expect(logTab(page)).toHaveAttribute("aria-selected", "true");
}

test.describe("DB を使う教材の単独の画面を 390×664 から 1024×768 に広げる", () => {
  test.use({ viewport: { width: 390, height: 664 } });

  for (const [button, target] of [
    ["キー", (page: Page) => key(page, ";")],
    ["「実行」", (page: Page) => keyBar(page).getByTestId("playground-code-key-run")],
  ] as const) {
    test(`SQL の入力欄が隠れるときは、列の${button}にあったフォーカスがコードの入力欄に移ること`, async ({
      page,
    }) => {
      await fakeRuntimeBackend(page);
      await page.goto(await serveProject(page, "node-db"));
      await paneTab(page, "SQL").click();
      await sqlContent(page).click();
      await openKeyboard(page, KEYBOARD);
      await target(page).focus();
      await expect(target(page)).toBeFocused();
      await page.setViewportSize({ width: 1024, height: 768 });
      await expect(keyBar(page)).toBeHidden();
      await expect(sqlContent(page)).toBeHidden();
      await expect(editorContent(page)).toBeFocused();
      await expect(logTab(page)).toHaveAttribute("aria-selected", "true");
    });

    test(`入力欄が両方とも見えないときは、キーで移った列の${button}にあったフォーカスがエディタの領域の全体に移り、輪が出ること`, async ({
      page,
    }) => {
      await openSqlWithoutFile(page);
      await tabToBar(page, page);
      await tabUntil(page, target(page));
      await widenWithoutInputs(page);
      await expect(editorRegion(page)).toHaveCSS("outline-style", "solid");
      await expect(editorRegion(page)).toHaveCSS("outline-width", "2px");
      await expect(editorRegion(page)).toHaveCSS("outline-offset", "-2px");
      await page.keyboard.press("Tab");
      await expect(editorRegion(page)).not.toBeFocused();
      await expect(editorRegion(page)).not.toHaveAttribute("tabindex");
      await expect(editorRegion(page)).not.toHaveAttribute("data-focus-ring");
    });

    test(`入力欄が両方とも見えないときは、押して操作した後の列の${button}にあったフォーカスがエディタの領域の全体に移り、輪が出ないこと`, async ({
      page,
    }) => {
      await openSqlWithoutFile(page);
      // constraint: 列は pointerdown を打ち消すので、押してもフォーカスは移らない。キーを使わずに列へ移すには focus() を呼ぶ
      await target(page).focus();
      await expect(target(page)).toBeFocused();
      await widenWithoutInputs(page);
      await expect(editorRegion(page)).toHaveCSS("outline-style", "none");
    });
  }
});

test.describe("記事の枠の上下の配置のキーの列", () => {
  test.use({ viewport: { width: 900, height: 900 } });

  test("プレビューが見えているときに「実行」を押すと、開始と失敗の Toast を出さないこと", async ({
    page,
    baseURL,
  }) => {
    const { frame, inner } = await typeCodeInArticle(page, baseURL ?? "", false);
    await expect(previewUrl(frame)).toBeVisible();
    await keyRun(frame).click();
    await expect.poll(() => startCount(inner)).toBeGreaterThan(1);
    await expect(runStarted(frame)).toBeHidden();
    await driveFakeRuntime(inner, "exitCommand(1)");
    await expect(bootingNotice(frame)).toContainText(SERVER_FAILED);
    await expect(statusWith(frame, SERVER_FAILED)).toHaveCount(1);
    await expect(runFailed(frame)).toBeHidden();
  });

  test("失敗の Toast が出た後に、プレビューを出して押し直した実行の失敗は、Toast にしないこと", async ({
    page,
    baseURL,
  }) => {
    const { frame, inner, switchPanel } = await typeCodeInArticle(page, baseURL ?? "", false);
    await switchPanel("ログ");
    await keyRun(frame).click();
    await expect(runStarted(frame)).toBeVisible();
    await expect.poll(() => startCount(inner)).toBeGreaterThan(1);
    await driveFakeRuntime(inner, "exitCommand(1)");
    await expect(runFailed(frame)).toBeVisible();
    await switchPanel("プレビュー");
    await failAfter(inner, () => keyRun(frame).click());
    await expect(bootingNotice(frame)).toContainText(SERVER_FAILED);
    await expect(runFailed(frame)).toBeHidden();
  });
});

test.describe("触る端末のキーの列（390×664）", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true });

  test("ターミナルの入力中は今のキーの列だけを出し、プレビューの URL の欄ではキーの列を出さないこと", async ({
    page,
  }) => {
    await openCode(page);
    await paneTerminalTab(page).click();
    await terminalTextarea(page).focus();
    await openKeyboard(page, KEYBOARD);
    await expect(page.getByTestId("playground-code-terminal-keys")).toBeVisible();
    await expect(keyBar(page)).toBeHidden();
    await closeKeyboard(page);

    await panePreviewTab(page).click();
    await page.getByTestId("playground-code-url").focus();
    await openKeyboard(page, KEYBOARD);
    await expect(page.getByTestId("playground-code-url")).toBeFocused();
    await expect(keyBar(page)).toBeHidden();
  });

  test("「保存」と「実行」は、44px 四方の端でも押せること", async ({ page }) => {
    await openCode(page);
    await startTyping(page);
    // constraint: 端の線の上は隣の要素に当たるので、0.5px 内側を押す
    const edge = 21.5;
    for (const name of ["保存", "実行"]) {
      const button = key(page, name);
      const box = await boxOf(button);
      for (const [dx, dy] of [
        [-edge, -edge],
        [edge, -edge],
        [-edge, edge],
        [edge, edge],
      ] as const) {
        const point = { x: box.x + box.width / 2 + dx, y: box.y + box.height / 2 + dy };
        const hit = await button.evaluate(
          (element, { x, y }) => element.contains(document.elementFromPoint(x, y)),
          point,
        );
        expect(hit, `${name} ${dx},${dy}`).toBe(true);
      }
    }
  });

  test("「キーボードを閉じる」を指で押すと、入力欄からフォーカスが外れ、面には移らないこと", async ({
    page,
  }) => {
    await openCode(page);
    await startTyping(page);
    await key(page, "キーボードを閉じる").tap();
    await closeKeyboard(page);
    await expect(keyBar(page)).toBeHidden();
    await expect(editorContent(page)).not.toBeFocused();
    await expect(focused(page)).toHaveCount(0);
  });

  test("ファイルを切り替えた直後の「取り消す」は、前のファイルの書き換えを戻さないこと", async ({
    page,
  }) => {
    await openCode(page);
    await startTyping(page);
    await page.keyboard.type("// only766");
    await page.getByTestId("playground-code-file-picker").click();
    await treeItem(page, "package.json").click();
    await editorContent(page).click();
    await expect(keyBar(page)).toBeVisible();
    await key(page, "取り消す").click();
    await expect(editorContent(page)).toContainText("{");
    await expect(editorContent(page)).not.toContainText("createServer");
    await firstFileTab(page).click();
    await expect(editorContent(page)).toContainText("// only766");
  });
});

const centerOf = async (target: Locator) => {
  const box = await boxOf(target);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

for (const pointer of ["マウス", "指"] as const) {
  test.describe(`入力中に列の外を${pointer}で押す`, () => {
    test.use({ viewport: { width: 620, height: 700 }, hasTouch: pointer === "指" });

    /** 要素の中央を 1 回押す。押し始めで要素が動いても、押す位置は追わない */
    const press = async (page: Page, target: Locator) => {
      const { x, y } = await centerOf(target);
      if (pointer === "マウス") await page.mouse.click(x, y);
      else await page.touchscreen.tap(x, y);
    };

    for (const [width, height] of [
      [620, 700],
      [900, 900],
    ] as const) {
      test(`${width}×${height} で、下のパネルのタブが 1 回で切り替わり、押し終えると列が消えること`, async ({
        page,
        baseURL,
      }) => {
        await page.setViewportSize({ width, height });
        const { frame } = await typeCodeInArticle(page, baseURL ?? "", false);
        await press(page, panelTab(frame, "ログ"));
        await expect(panelTab(frame, "ログ")).toHaveAttribute("aria-selected", "true");
        await expect(keyBar(frame)).toBeHidden();
      });
    }

    test("「SQL を実行」が 1 回で実行されること", async ({ page, baseURL }) => {
      const { frame } = await typeInSqlOnlyArticle(page, baseURL ?? "");
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type(SQL);
      // constraint: 補完の一覧が残ると、「SQL を実行」に重なる
      await expect(sqlCompletionList(frame)).toBeHidden();
      await press(page, sqlRunButton(frame));
      await waitForResult(resultCell(frame, "766"));
    });

    test("SQL の欄に入力中でも、結果のタブが 1 回で切り替わること", async ({ page, baseURL }) => {
      const { frame } = await typeInSqlOnlyArticle(page, baseURL ?? "");
      await press(page, sqlSwitchTab(frame, "テーブル"));
      await expect(sqlSwitchTab(frame, "テーブル")).toHaveAttribute("aria-selected", "true");
      await expect(keyBar(frame)).toBeHidden();
    });

    test("キーを押すと、入力欄に文字が入ること", async ({ page, baseURL }) => {
      const { frame } = await typeCodeInArticle(page, baseURL ?? "", false);
      await press(page, key(frame, "("));
      await press(page, key(frame, ")"));
      await expect(editorContent(frame)).toContainText("()");
      await expect(editorContent(frame)).toBeFocused();
    });

    test("タブの外で離したときは切り替わらず、列が残り続けないこと", async ({ page, baseURL }) => {
      const { frame } = await typeCodeInArticle(page, baseURL ?? "", false);
      const tab = panelTab(frame, "ログ");
      if (pointer === "指") {
        // constraint: 指を動かした操作はスクロールになり、フォーカスは入力欄に残る
        await swipe(tab, { x: 0, y: -120 });
        await expect(tab).toHaveAttribute("aria-selected", "false");
        await expect(keyBar(frame)).toBeVisible();
        await press(page, tab);
      } else {
        const { x, y } = await centerOf(tab);
        await page.mouse.move(x, y);
        await page.mouse.down();
        await expect(keyBar(frame)).toBeVisible();
        await page.mouse.move(x, y - 120);
        await expect(keyBar(frame)).toBeVisible();
        await page.mouse.up();
        await expect(tab).toHaveAttribute("aria-selected", "false");
      }
      await expect(keyBar(frame)).toBeHidden();
    });
  });
}

test.describe("タブを押している間とキーボードの操作（620×700）", () => {
  test.use({ viewport: { width: 620, height: 700 } });

  test("押したままウィンドウが非アクティブになると、列が消えること", async ({ page, baseURL }) => {
    const { frame, inner } = await typeCodeInArticle(page, baseURL ?? "", false);
    const { x, y } = await centerOf(panelTab(frame, "ログ"));
    await page.mouse.move(x, y);
    await page.mouse.down();
    await expect(panelTab(frame, "ログ")).toBeFocused();
    await expect(keyBar(frame)).toBeVisible();
    await inner.evaluate(() => window.dispatchEvent(new Event("blur")));
    await expect(keyBar(frame)).toBeHidden();
    await page.mouse.up();
  });

  test("入力欄を押したままウィンドウが非アクティブになると列が消え、戻ると出ること", async ({
    page,
    baseURL,
  }) => {
    const { frame, inner } = await typeCodeInArticle(page, baseURL ?? "", false);
    const { x, y } = await centerOf(editorContent(frame));
    await page.mouse.move(x, y);
    await page.mouse.down();
    await expect(editorContent(frame)).toBeFocused();
    // constraint: 自動のブラウザでは本物の非アクティブを作れないので、hasFocus を差し替えて blur を送る
    await inner.evaluate(() => {
      Object.defineProperty(document, "hasFocus", { configurable: true, value: () => false });
      document.activeElement?.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      window.dispatchEvent(new Event("blur"));
    });
    await expect(keyBar(frame)).toBeHidden();
    await page.mouse.up();
    await inner.evaluate(() => {
      Reflect.deleteProperty(document, "hasFocus");
      window.dispatchEvent(new Event("focus"));
    });
    await expect(keyBar(frame)).toBeVisible();
  });

  test("入力欄から枠の外へドラッグして離した後、キーボードで外へ移ると列が消えること", async ({
    playwright,
    baseURL,
  }) => {
    // constraint: 枠が親と別のプロセスのときだけ、枠の外で離した mouseup が枠に届かない
    const browser = await playwright.chromium.launch({ args: ["--site-per-process"] });
    try {
      const page = await browser.newPage({ viewport: { width: 620, height: 700 } });
      const { frame } = await typeCodeInArticle(page, baseURL ?? "", false);
      await articleFrameElement(page).evaluate((element) => {
        element.style.height = "500px";
      });
      const { x, y } = await centerOf(editorContent(frame));
      await page.mouse.move(x, y);
      await page.mouse.down();
      await expect(editorContent(frame)).toBeFocused();
      await page.mouse.move(x, 650, { steps: 5 });
      await expect(keyBar(frame)).toBeVisible();
      await page.mouse.up();
      await page.mouse.move(x, y, { steps: 5 });
      await page.keyboard.press("Escape");
      await page.keyboard.press("Shift+Tab");
      await expect(editorContent(frame)).not.toBeFocused();
      await expect(keyBar(frame)).toBeHidden();
    } finally {
      await browser.close();
    }
  });

  test("タブを押している間に別のボタンを離しても、押し終えるまで列が残ること", async ({
    page,
    baseURL,
  }) => {
    const { frame, inner } = await typeCodeInArticle(page, baseURL ?? "", false);
    const { x, y } = await centerOf(panelTab(frame, "ログ"));
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.down({ button: "middle" });
    await page.mouse.up({ button: "middle" });
    // constraint: 押し終わりの判定は次の task で動くので、描画を 2 回待ってから列を見る
    await inner.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    await expect(keyBar(frame)).toBeVisible();
    await page.mouse.up();
    await expect(keyBar(frame)).toBeHidden();
  });

  test("タブにフォーカスを移すと列が消え、矢印と Enter で切り替わること", async ({
    page,
    baseURL,
  }) => {
    const { frame } = await typeCodeInArticle(page, baseURL ?? "", false);
    await panelTab(frame, "プレビュー").focus();
    await expect(keyBar(frame)).toBeHidden();
    await page.keyboard.press("ArrowRight");
    await expect(panelTab(frame, "ログ")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(panelTab(frame, /^コンソール/)).toHaveAttribute("aria-selected", "true");
  });
});
