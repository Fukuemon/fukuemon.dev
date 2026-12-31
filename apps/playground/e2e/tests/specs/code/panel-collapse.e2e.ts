import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

import {
  emitFakeConsole,
  exitFakeCommand,
  fakeListeningCommands,
  fakeRuntimeBackend,
} from "../../fixtures/code-page";
import { openEmbeddedNode } from "../../fixtures/embedded";
import {
  consolePane,
  editorContent,
  logPane,
  narrowLogTab,
  panelErrors,
  panelFold,
  panelSeparator,
  panelTab,
  runButton,
} from "../../selectors/code-page";

const FAILURE_LINE = /が終了コード 0 で終わりました。/u;

test.beforeEach(async ({ page }) => {
  await fakeRuntimeBackend(page);
});

/** 単独の画面を開き、起動のコマンドが動くまで待つ。 */
const openRunning = async (page: Page) => {
  await page.goto("/code/");
  await expect(editorContent(page)).toBeVisible();
  await expect.poll(() => page.evaluate("window.__fakeRuntime.starts.length")).toBeGreaterThan(1);
};

test("畳んだ面に件数を出し、押すと面が開く。axe の違反が無く、開き直すと開いている", async ({
  page,
}) => {
  await openRunning(page);
  await panelFold(page).click();
  await expect(panelFold(page)).toHaveText("▲開く");
  await expect(panelSeparator(page)).toBeHidden();

  await emitFakeConsole(page, "error", "boom");
  await expect(panelErrors(page)).toHaveText("✕エラー 1 件");
  expect((await new AxeBuilder({ page }).analyze()).violations).toStrictEqual([]);

  await exitFakeCommand(page, 0);
  await expect(panelErrors(page)).toHaveText("✕エラー 2 件");
  await panelErrors(page).click();
  await expect(panelTab(page, "ログ")).toBeFocused();
  await expect(logPane(page)).toContainText(FAILURE_LINE);
  await expect(panelErrors(page)).toBeHidden();

  await panelFold(page).click();
  await page.reload();
  await expect(panelFold(page)).toHaveAttribute("aria-expanded", "true");
});

test("コンソールの error の件数を押すと、コンソールにその error が出る", async ({ page }) => {
  await openRunning(page);
  await panelFold(page).click();
  await emitFakeConsole(page, "error", "boom");

  await panelErrors(page).click();

  await expect(consolePane(page)).toContainText("boom");
});

test("「実行」を押すと、畳んだまま件数を消す", async ({ page }) => {
  await openRunning(page);
  await panelFold(page).click();
  await emitFakeConsole(page, "error", "boom");
  await expect(panelErrors(page)).toBeVisible();

  await runButton(page).click();

  await expect(panelErrors(page)).toBeHidden();
  await expect(panelFold(page)).toHaveAttribute("aria-expanded", "false");
});

test("強制カラーでも、件数と「開く」の境を引き、タブに選択中の印を出さない", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await openRunning(page);
  await panelFold(page).click();
  await emitFakeConsole(page, "error", "boom");

  for (const button of [panelFold(page), panelErrors(page)]) {
    await expect(button).toBeVisible();
    await expect(button).not.toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
    await expect(button).toHaveCSS("border-top-width", "1px");
  }
  await expect(panelTab(page, "ログ")).toHaveAttribute("aria-selected", "false");
});

test.describe("触る端末", () => {
  test.use({ hasTouch: true });

  test("「畳む」と件数は、中心から上下 21px を押せる", async ({ page }) => {
    await openRunning(page);
    await panelFold(page).click();
    await emitFakeConsole(page, "error", "boom");

    for (const button of [panelFold(page), panelErrors(page)]) {
      await expect(button).toBeVisible();
      const hits = await button.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        return [-21, 21].map((offset) =>
          element.contains(document.elementFromPoint(x, y + offset)),
        );
      });
      expect(hits).toStrictEqual([true, true]);
    }
  });
});

const ENDINGS = [
  { name: "待ち受ける前", listens: false },
  { name: "待ち受けた後、画面が出る前", listens: true },
];

for (const ending of ENDINGS) {
  for (const size of [
    { name: "スマホ", width: 390, height: 664 },
    { name: "高さ 500px 未満", width: 1280, height: 450 },
  ]) {
    test(`${size.name}の画面は「畳む」と件数を出さず、${ending.name}の終了の行は「ログ」に出る`, async ({
      page,
    }) => {
      if (ending.listens) await fakeListeningCommands(page);
      await page.setViewportSize(size);
      await openRunning(page);
      await exitFakeCommand(page, 0);

      await narrowLogTab(page).click();

      await expect(logPane(page)).toContainText(FAILURE_LINE);
      await expect(panelFold(page)).toBeHidden();
      await expect(panelErrors(page)).toBeHidden();
    });
  }

  test(`記事の中の枠は「畳む」と件数を出さず、${ending.name}の終了の行は「ログ」に出る`, async ({
    page,
  }) => {
    if (ending.listens) await fakeListeningCommands(page);
    const frame = await openEmbeddedNode(page);
    await runButton(frame).click();
    const child = page.frames().find((candidate) => candidate !== page.mainFrame());
    if (!child) throw new Error("枠が無い");
    await expect
      .poll(() => child.evaluate("window.__fakeRuntime.starts.length"))
      .toBeGreaterThan(1);
    await exitFakeCommand(child, 0);

    await panelTab(frame, "ログ").click();

    await expect(logPane(frame)).toContainText(FAILURE_LINE);
    await expect(panelFold(frame)).toBeHidden();
  });
}
