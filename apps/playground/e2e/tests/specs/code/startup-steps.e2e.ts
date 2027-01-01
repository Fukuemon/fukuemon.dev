import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

import {
  countAnnounced,
  countAnnouncements,
  driveFakeRuntime,
  fakeInstallExitCode,
  fakeRelayPage,
  fakeRuntimeBackend,
  fakeRuntimeFlags,
} from "../../fixtures/code-page";
import { openNodeDatabasePage } from "../../fixtures/connected";
import { openEmbeddedNode } from "../../fixtures/embedded";
import {
  bootingNotice,
  editorContent,
  panelErrors,
  panelFold,
  panelNotice,
  panelNoticeBrowsers,
  panelTab,
  paneSeparator,
  placeholderLines,
  previewFrame,
  previewReload,
  previewUrl,
  restartMenuItem,
  runButton,
  saveButton,
  startupStepItems,
  startupSteps,
  statusWith,
  textOnPage,
  toolbarMenu,
  waitingRunNotice,
} from "../../selectors/code-page";

const SERVER_FAILED = "サーバーが起動せずに終わりました";
const TIMEOUT_TITLE = "プレビューを開けません";
const BOOTING = "Node の実行環境を起動しています";

test.beforeEach(async ({ page }) => {
  await fakeRuntimeBackend(page);
  await fakeRelayPage(page);
});

/** 3 つの段階の状態が、上から expected になるのを待つ。 */
const expectStates = async (page: Page, expected: readonly string[]) => {
  for (const [index, state] of expected.entries()) {
    await expect(startupStepItems(page).nth(index)).toHaveAttribute("data-state", state);
  }
};

/** 中継のページが読み込みの知らせを待つのを確かめてから、画面が出たことを知らせる。 */
const showScreen = async (page: Page) => {
  await expect.poll(() => page.evaluate<number>("window.__fakeRelays.length")).toBeGreaterThan(0);
  await driveFakeRuntime(page, "showScreen()");
};
const startCount = (page: Page) =>
  page.evaluate<number>("window.__fakeRuntime?.starts.length ?? 0");

/** 単独の画面を開き、起動のコマンドが始まるまで待つ。 */
const openStarted = async (page: Page) => {
  await page.goto("/code/");
  await expect(editorContent(page)).toBeVisible();
  await expect.poll(() => startCount(page)).toBeGreaterThan(1);
  await expect(startupSteps(page)).toBeVisible();
};

const axe = async (page: Page) =>
  (await new AxeBuilder({ page }).exclude("iframe").analyze()).violations;

test("起動の段階が順に進み、画面が出るまで URL の欄を使えなくする。axe の違反が無い", async ({
  page,
}) => {
  await fakeRuntimeFlags(page, { __fakeBootHangs: true, __fakeInstallHangs: true });
  await page.goto("/code/");
  await expect(bootingNotice(page)).toContainText(BOOTING);
  await expect(bootingNotice(page)).toContainText("ディスクを取得しています。");
  await expectStates(page, ["current", "todo", "todo"]);
  await expect(previewUrl(page)).toHaveAttribute("placeholder", "準備中");
  await expect(previewUrl(page)).toHaveAttribute("readonly", "");
  await expect(previewReload(page)).toBeHidden();
  await expect(placeholderLines(page)).toHaveCount(2);
  expect(await axe(page)).toStrictEqual([]);

  await driveFakeRuntime(page, "finishBoot()");
  await expect(placeholderLines(page)).toHaveCount(0);
  await expectStates(page, ["done", "current", "todo"]);
  await expect(bootingNotice(page)).toContainText("npm install を実行しています。");

  await driveFakeRuntime(page, "finishInstall(0)");
  await expectStates(page, ["done", "done", "current"]);
  await expect(bootingNotice(page)).toContainText("開発サーバーを起動しています。");

  await driveFakeRuntime(page, "listen(3000)");
  await expect(bootingNotice(page)).toContainText("画面を読み込んでいます。");
  await expectStates(page, ["done", "done", "current"]);
  await expect(previewFrame(page)).toBeVisible();
  await expect(previewReload(page)).toBeHidden();
  await expect(previewUrl(page)).toHaveValue("");

  await showScreen(page);
  await expect(startupSteps(page)).toBeHidden();
  await expect(previewUrl(page)).toHaveValue(/^localhost:3000/u);
  await expect(previewReload(page)).toBeVisible();
});

test("画面が 30 秒たっても出ないときは、段階を消して「プレビューを開けません」にする", async ({
  page,
}) => {
  await page.clock.install();
  await openStarted(page);
  await driveFakeRuntime(page, "listen(3000)");
  await expect(previewFrame(page)).toBeVisible();

  await page.clock.fastForward(31_000);

  await expect(textOnPage(page, TIMEOUT_TITLE)).toBeVisible();
  await expect(startupSteps(page)).toBeHidden();
  await expect(textOnPage(page, SERVER_FAILED)).toBeHidden();
  await expect(previewReload(page)).toBeVisible();
});

test("待ち受けていない時間が長く続いても、失敗にせず段階を出し続ける", async ({ page }) => {
  await page.clock.install();
  await openStarted(page);

  await page.clock.fastForward(120_000);

  await expectStates(page, ["done", "done", "current"]);
  await expect(textOnPage(page, SERVER_FAILED)).toBeHidden();
});

for (const ending of [
  { name: "待ち受ける前の終了コード 1", code: 1, listens: false },
  { name: "待ち受ける前の終了コード 0", code: 0, listens: false },
  { name: "待ち受けた後の終了コード 0", code: 0, listens: true },
]) {
  test(`${ending.name}は起動の失敗にする。axe の違反が無い`, async ({ page }) => {
    await openStarted(page);
    if (ending.listens) await driveFakeRuntime(page, "listen(3000)");

    await driveFakeRuntime(page, `exitCommandAt(0, ${ending.code})`);
    await driveFakeRuntime(page, "closePorts()");

    await expect(bootingNotice(page)).toContainText(SERVER_FAILED);
    await expect(bootingNotice(page)).toContainText("ログで原因を確認し");
    await expect(bootingNotice(page)).toContainText(
      "直らないときは、「…」から「実行環境を再起動」を押してください。",
    );
    await expectStates(page, ["done", "done", "failed"]);
    await expect(previewUrl(page)).not.toHaveAttribute("placeholder", "準備中");
    await expect(statusWith(page, SERVER_FAILED)).toHaveCount(1);
    expect(await axe(page)).toStrictEqual([]);
  });
}

test("失敗の後に「実行」を押すと、失敗を消して 3 からやり直し、ターミナルのサーバーの画面も出す", async ({
  page,
}) => {
  await openStarted(page);
  await driveFakeRuntime(page, "exitCommandAt(0, 1)");
  await expect(bootingNotice(page)).toContainText(SERVER_FAILED);

  await runButton(page).click();
  await expect(bootingNotice(page)).toContainText(BOOTING);
  await expect(textOnPage(page, SERVER_FAILED)).toHaveCount(0);
  await expectStates(page, ["done", "done", "current"]);

  await expect.poll(() => startCount(page)).toBeGreaterThan(2);
  await driveFakeRuntime(page, "exitCommandAt(1, 1)");
  await expect(bootingNotice(page)).toContainText(SERVER_FAILED);
  await driveFakeRuntime(page, "openPort(3000)");
  await expect(previewFrame(page)).toBeVisible();
  await showScreen(page);
  await expect(startupSteps(page)).toBeHidden();
});

test("画面が出た後の「実行」は、3 から段階を出し直し、サーバーが全て終わると 1 行の文にする", async ({
  page,
}) => {
  await openStarted(page);
  await driveFakeRuntime(page, "listen(3000)");
  await expect(previewFrame(page)).toBeVisible();
  await showScreen(page);
  await expect(startupSteps(page)).toBeHidden();

  await runButton(page).click();
  await expectStates(page, ["done", "done", "current"]);
  await driveFakeRuntime(page, "closePorts()");
  await expect.poll(() => startCount(page)).toBeGreaterThan(2);
  await driveFakeRuntime(page, "listen(3000)");
  await showScreen(page);
  await expect(startupSteps(page)).toBeHidden();

  await editorContent(page).click();
  await page.keyboard.type("// 保存\n");
  await saveButton(page).click();
  await expectStates(page, ["done", "done", "current"]);
  await driveFakeRuntime(page, "closePorts()");
  await expect.poll(() => startCount(page)).toBeGreaterThan(3);
  await driveFakeRuntime(page, "listen(3000)");
  await showScreen(page);
  await expect(startupSteps(page)).toBeHidden();

  await driveFakeRuntime(page, "exitCommandAt(2, 0)");
  await driveFakeRuntime(page, "closePorts()");
  await expect(textOnPage(page, "サーバーの起動を待っています")).toBeVisible();
  await expect(startupSteps(page)).toBeHidden();
  await expect(textOnPage(page, SERVER_FAILED)).toHaveCount(0);
});

test("失敗の表示は、画面が 30 秒たっても出なくても残す", async ({ page }) => {
  await page.clock.install();
  await fakeRuntimeFlags(page, { __fakeKeepsPorts: true });
  await openStarted(page);
  await driveFakeRuntime(page, "listen(3000)");
  await driveFakeRuntime(page, "exitCommandAt(0, 1)");
  await expect(bootingNotice(page)).toContainText(SERVER_FAILED);

  await page.clock.fastForward(31_000);

  await expect(bootingNotice(page)).toContainText(SERVER_FAILED);
  await expect(textOnPage(page, TIMEOUT_TITLE)).toBeHidden();
  await expect(previewReload(page)).toBeVisible();
});

test("畳んでいる間の起動の失敗は、題を読み、件数は数えるが読まない", async ({ page }) => {
  await openStarted(page);
  await panelFold(page).click();

  await driveFakeRuntime(page, "exitCommandAt(0, 1)");

  await expect(panelErrors(page)).toHaveText("✕エラー 1 件");
  await expect(statusWith(page, SERVER_FAILED)).toHaveCount(1);
  await expect(statusWith(page, "エラー 1 件")).toHaveCount(0);
});

test("起動のコマンドを始められないと、本文は「もう一度実行してください。」にする。axe の違反が無い", async ({
  page,
}) => {
  await fakeRuntimeFlags(page, { __fakeStartFails: true });
  await page.goto("/code/");

  await expect(bootingNotice(page)).toContainText(SERVER_FAILED);
  await expect(bootingNotice(page)).toContainText("もう一度実行してください。");
  await expect(bootingNotice(page)).not.toContainText("ログで原因を確認し");
  await expectStates(page, ["done", "done", "failed"]);
  expect(await axe(page)).toStrictEqual([]);
});

test("npm install の失敗は、2 に失敗の印を付けて今の文を出す。axe の違反が無い", async ({
  page,
}) => {
  await fakeInstallExitCode(page, 1);
  await page.goto("/code/");

  await expect(bootingNotice(page)).toContainText("npm install が失敗しました");
  await expectStates(page, ["done", "failed", "todo"]);
  await expect(previewUrl(page)).not.toHaveAttribute("placeholder", "準備中");
  expect(await axe(page)).toStrictEqual([]);
});

test("実行環境の起動の失敗は、1 に失敗の印を付けて今の文を出す。axe の違反が無い", async ({
  page,
}) => {
  await fakeRuntimeFlags(page, { __fakeBootFails: true });
  await page.goto("/code/");

  await expect(bootingNotice(page)).toContainText("実行環境を起動できませんでした。");
  await expectStates(page, ["failed", "todo", "todo"]);
  expect(await axe(page)).toStrictEqual([]);
});

test("保存したファイルがある 2 回目の訪問は、2 まで印を付けて止まり、「実行」で 3 を始める。axe の違反が無い", async ({
  page,
}) => {
  await openStarted(page);
  await editorContent(page).click();
  await page.keyboard.type("// 保存\n");
  await saveButton(page).click();
  await expect(textOnPage(page, "保存しました").first()).toBeVisible();
  await page.reload();

  await expect(waitingRunNotice(page)).toContainText("実行を押すと、開発サーバーを起動します");
  await expect(waitingRunNotice(page)).toContainText("「実行」を押すと始まる");
  await expectStates(page, ["done", "done", "todo"]);
  await expect(previewUrl(page)).not.toHaveAttribute("placeholder", "準備中");
  expect(await axe(page)).toStrictEqual([]);

  await runButton(page).click();
  await expectStates(page, ["done", "done", "current"]);
});

test("対応していないブラウザでは、段階を出さない", async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { __fakeUnsupported: true });
  });
  const frame = await openEmbeddedNode(page);

  await expect(
    textOnPage(frame, "このブラウザでは、Node の実行環境を動かせません。").first(),
  ).toBeVisible();
  await expect(startupSteps(frame)).toHaveCount(0);
});

const waitForRelay = (page: Page) =>
  expect.poll(() => page.evaluate<number>("window.__fakeRelays.length")).toBeGreaterThan(0);

for (const order of [
  { name: "失敗した読み込みの知らせが先", steps: ["failScreen()", "exitCommandAt(0, 1)"] },
  { name: "コマンドの終了が先", steps: ["exitCommandAt(0, 1)", "failScreen()"] },
]) {
  test(`待ち受けた後に画面の前に落ち、${order.name}でも、起動の失敗を残す`, async ({ page }) => {
    await fakeRuntimeFlags(page, { __fakeKeepsPorts: true });
    await openStarted(page);
    await driveFakeRuntime(page, "listen(3000)");
    await waitForRelay(page);
    await page.evaluate(`window.__loaded = 0; addEventListener("message", (event) => {
      if (event.data?.type === "preview:loaded") window.__loaded += 1;
    })`);

    for (const step of order.steps) await driveFakeRuntime(page, step);
    await expect.poll(() => page.evaluate<number>("window.__loaded")).toBeGreaterThan(0);
    await page.evaluate(
      "new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))",
    );

    await expect(bootingNotice(page)).toContainText(SERVER_FAILED);
    await expectStates(page, ["done", "done", "failed"]);
  });
}

test("段階の間にターミナルから起動した別のサーバーの画面を出し、起動中の題は 1 回だけ読む", async ({
  page,
}) => {
  await countAnnouncements(page, BOOTING);
  await fakeRuntimeFlags(page, { __fakeBootHangs: true, __fakeInstallHangs: true });
  await page.goto("/code/");
  await expect(bootingNotice(page)).toContainText("ディスクを取得しています。");
  await driveFakeRuntime(page, "finishBoot()");
  await expectStates(page, ["done", "current", "todo"]);
  await driveFakeRuntime(page, "finishInstall(0)");
  await expect.poll(() => startCount(page)).toBeGreaterThan(1);
  await expectStates(page, ["done", "done", "current"]);

  await driveFakeRuntime(page, "openPort(4000)");
  await showScreen(page);

  await expect(startupSteps(page)).toBeHidden();
  await expect(previewUrl(page)).toHaveValue(/^localhost:4000/u);
  expect(await countAnnounced(page)).toBe(1);
});

test("ターミナルのサーバーの画面を出している間に、やり直した起動のコマンドが失敗すると、その画面を出す", async ({
  page,
}) => {
  await openStarted(page);
  await driveFakeRuntime(page, "exitCommandAt(0, 1)");
  await driveFakeRuntime(page, "openPort(3000)");
  await showScreen(page);
  await expect(startupSteps(page)).toBeHidden();
  await runButton(page).click();
  await expect.poll(() => startCount(page)).toBeGreaterThan(2);
  await expectStates(page, ["done", "done", "current"]);

  await driveFakeRuntime(page, "exitCommandAt(1, 1)");

  await expect(startupSteps(page)).toBeHidden();
  await expect(previewUrl(page)).toHaveValue(/^localhost:3000/u);
  await expect(textOnPage(page, SERVER_FAILED)).toHaveCount(0);
});

/** ターミナルのサーバーの画面を terminal 番で見ている間に「実行」を押し、起動のコマンドを command 番で待ち受けさせる。 */
const rerunOnOtherPort = async (page: Page, terminal: number, command: number) => {
  await openStarted(page);
  await driveFakeRuntime(page, "exitCommandAt(0, 1)");
  await driveFakeRuntime(page, `openPort(${terminal})`);
  await showScreen(page);
  await expect(startupSteps(page)).toBeHidden();
  await runButton(page).click();
  await expect.poll(() => startCount(page)).toBeGreaterThan(2);
  await driveFakeRuntime(page, `listen(${command})`);
  await expectStates(page, ["done", "done", "current"]);
};

for (const ports of [
  { terminal: 3000, command: 3001 },
  { terminal: 4000, command: 3000 },
]) {
  test(`起動のコマンドの ${ports.command} 番の画面が 30 秒たっても出ないと、${ports.terminal} 番のターミナルのサーバーの画面に戻す`, async ({
    page,
  }) => {
    await page.clock.install();
    await rerunOnOtherPort(page, ports.terminal, ports.command);

    await page.clock.fastForward(31_000);

    await expect(startupSteps(page)).toBeHidden();
    await expect(previewUrl(page)).toHaveValue(new RegExp(`^localhost:${ports.terminal}`, "u"));
    await expect(textOnPage(page, TIMEOUT_TITLE)).toBeHidden();
    await expect(previewReload(page)).toBeVisible();
  });
}

test("自分で選んだポートは、時間切れで画面を戻すときも変えない", async ({ page }) => {
  await page.clock.install();
  await rerunOnOtherPort(page, 4000, 3000);
  await page.clock.fastForward(31_000);
  await expect(previewUrl(page)).toHaveValue(/^localhost:4000/u);

  await previewUrl(page).fill("localhost:3000");
  await previewUrl(page).press("Enter");
  await runButton(page).click();
  await expect.poll(() => startCount(page)).toBeGreaterThan(3);
  await driveFakeRuntime(page, "listen(3000)");
  await page.clock.fastForward(31_000);

  await expect(textOnPage(page, TIMEOUT_TITLE)).toBeVisible();
});

test("起動のコマンドが待ち受けていない間は、ターミナルのサーバーの時間切れで段階を消さない", async ({
  page,
}) => {
  await page.clock.install();
  await openStarted(page);
  await driveFakeRuntime(page, "openPort(4000)");
  await expect(previewFrame(page)).toBeVisible();

  await page.clock.fastForward(31_000);

  await expectStates(page, ["done", "done", "current"]);
  await expect(textOnPage(page, TIMEOUT_TITLE)).toBeHidden();
});

test("失敗の後に実行環境を起動し直すと、起動中の題をもう一度読む", async ({ page }) => {
  await countAnnouncements(page, BOOTING);
  await openStarted(page);
  await driveFakeRuntime(page, "exitCommandAt(0, 1)");
  await expect(bootingNotice(page)).toContainText(SERVER_FAILED);
  const before = await countAnnounced(page);

  await page.evaluate("window.__fakeBootHangs = true");
  await toolbarMenu(page).click();
  await restartMenuItem(page).click();

  // constraint: 起動し直しの間は、前の画面が隠れたまま DOM に残る
  await expect(bootingNotice(page).filter({ visible: true })).toContainText(BOOTING);
  await expect.poll(() => countAnnounced(page)).toBe(before + 1);
});

test.describe("高さ 600px の画面で下のパネルを最小にした場合", () => {
  test.use({ viewport: { width: 1280, height: 600 } });

  for (const [name, pane] of [
    ["ログ", "ログ"],
    ["ターミナル", "ターミナル"],
    ["コンソール", "コンソール"],
    ["ネットワーク", "HTTP の流れ"],
    ["SQL", "SQL"],
    ["ER 図", "ER 図"],
  ] as const) {
    test(`起動の失敗の案内を、${name}のタブでキーボードで最後まで送って読める`, async ({
      page,
    }) => {
      await fakeRuntimeFlags(page, { __fakeBootFails: true });
      await openNodeDatabasePage(page);
      await paneSeparator(page, "ターミナルの高さ").press("End");
      await panelTab(page, name).click();

      const notice = panelNotice(page, pane);
      await notice.focus();
      await page.keyboard.press("End");

      await expect
        .poll(() => notice.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop))
        .toBeLessThan(1);

      await expect(panelNoticeBrowsers(page, pane)).toBeInViewport({ ratio: 1 });
    });
  }
});
