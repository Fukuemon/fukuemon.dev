import { expect, test } from "@playwright/test";

import {
  driveFakeRuntime,
  fakeRelayPage,
  fakeRuntimeBackend,
  readFakeRuntime,
} from "../../fixtures/code-page";
import { recordDatabaseTiming } from "../../fixtures/database-timing";
import { breakStorage, removeSavedFile, savedFilePaths } from "../../fixtures/storage";
import {
  editorContent,
  firstTreeItem,
  logLines,
  pageBody,
  previewUrl,
  runButton,
  sqlContent,
  terminalInput,
  terminalTab,
  treeItemNamed,
} from "../../selectors/code-page";
import { waitForDatabase } from "./steps";

test.describe("Node の画面の手動の保存", () => {
  test.beforeEach(async ({ page }) => {
    await fakeRuntimeBackend(page);
    await page.goto("/code/");
    await expect(editorContent(page)).toBeVisible();
  });

  test("キーボードだけで、書き換え、保存、実行ができる", async ({ page }) => {
    const starts = async () => (await readFakeRuntime(page)).starts.length;
    await editorContent(page).focus();
    await page.keyboard.type("// edited");
    // constraint: 開いたときの npm install と起動のコマンドが起動する前に保存すると、その起動を保存の後の起動と数える
    await expect.poll(starts).toBe(2);
    await page.keyboard.press("ControlOrMeta+s");

    await expect(page.getByTestId("playground-code-save-toast")).toContainText(
      "保存しました。実行し直します",
    );
    await expect(page.getByTestId("playground-code-save-status")).toContainText("保存済み");
    await expect(editorContent(page)).toContainText("// edited");
    await expect.poll(starts).toBe(3);

    await page.keyboard.press("ControlOrMeta+Enter");

    await expect.poll(starts).toBe(4);

    await page.reload();

    await expect(editorContent(page)).toContainText("// edited");
  });

  test("ファイルの一覧で保存のキーを押すと、ブラウザの保存を止めて保存する", async ({ page }) => {
    await page.evaluate(() => {
      window.addEventListener("keydown", (event) => {
        if (event.key === "s") document.body.dataset["prevented"] = String(event.defaultPrevented);
      });
    });
    await firstTreeItem(page).focus();
    await page.keyboard.press("ControlOrMeta+s");

    await expect(page.getByTestId("playground-code-save-toast")).toBeVisible();
    await expect(pageBody(page)).toHaveAttribute("data-prevented", "true");
  });

  test("端末の Ctrl+S は、シェルに渡して保存しない", async ({ page }) => {
    await terminalTab(page).click();
    await terminalInput(page).focus();
    await page.keyboard.press("Control+s");

    await expect.poll(async () => (await readFakeRuntime(page)).shellInput).toContain("\u0013");
    await expect(page.getByTestId("playground-code-save-toast")).toBeHidden();
  });

  test("端末の Command+S は、シェルに渡さず保存する", async ({ page }) => {
    await terminalTab(page).click();
    await terminalInput(page).focus();
    await page.keyboard.press("Meta+s");

    await expect(page.getByTestId("playground-code-save-toast")).toBeVisible();
    expect((await readFakeRuntime(page)).shellInput).toStrictEqual([]);
  });

  for (const key of ["Control+s", "Meta+s"]) {
    test(`ログの面の ${key} は、ブラウザの保存を止めて保存する`, async ({ page }) => {
      await page.evaluate(() => {
        window.addEventListener("keydown", (event) => {
          if (event.key === "s")
            document.body.dataset["prevented"] = String(event.defaultPrevented);
        });
      });
      await logLines(page).focus();
      await page.keyboard.press(key);

      await expect(page.getByTestId("playground-code-save-toast")).toBeVisible();
      await expect(pageBody(page)).toHaveAttribute("data-prevented", "true");
    });
  }

  test("? キーで、キーの一覧を開く", async ({ page }) => {
    await page.getByTestId("playground-code-save").focus();
    await page.keyboard.press("?");

    await expect(page.getByTestId("playground-code-shortcuts-dialog")).toBeVisible();
  });
});

test("lock の無い保存から React のサンプルを開くと、編集が残り、画面が出る", async ({ page }) => {
  await fakeRuntimeBackend(page);
  await fakeRelayPage(page);
  await page.goto("/code/?runtimes=node&sample=react-vite");
  await editorContent(page).focus();
  await page.keyboard.type("// edited");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByTestId("playground-code-save-status")).toContainText("保存済み");
  // constraint: 保存の後の起動し直しが終わる前にレコードを書き換えると、後の保存が lock を書き戻す
  await expect.poll(async () => (await readFakeRuntime(page)).starts.length).toBe(3);
  await removeSavedFile(page, "node:sample:react-vite", "package-lock.json");
  expect(await savedFilePaths(page, "node:sample:react-vite")).not.toContain("package-lock.json");

  await page.reload();

  await expect(editorContent(page)).toContainText("// edited");
  await expect(treeItemNamed(page, "package-lock.json")).toBeVisible();
  await runButton(page).click();
  await expect.poll(async () => (await readFakeRuntime(page)).starts.length).toBeGreaterThan(1);
  await driveFakeRuntime(page, "listen(5173)");
  await expect.poll(() => page.evaluate<number>("window.__fakeRelays.length")).toBeGreaterThan(0);
  await driveFakeRuntime(page, "showScreen()");
  await expect(previewUrl(page)).toHaveValue(/^localhost:5173/u);
});

test("SQL だけの画面は、保存だけをして SQL を実行しない", async ({ page }) => {
  await recordDatabaseTiming(page);
  await page.goto("/code/?runtimes=sql");
  await sqlContent(page).focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("select 42 as answer;");
  await page.keyboard.press("ControlOrMeta+s");

  await expect(page.getByTestId("playground-code-save-toast")).toContainText("保存しました");
  await expect(page.getByTestId("playground-code-sql-result")).not.toContainText("answer");

  await waitForDatabase(page);
  await page.keyboard.press("ControlOrMeta+Enter");

  await expect(page.getByTestId("playground-code-sql-result")).toContainText("answer");

  await sqlContent(page).focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("select 7 as rewritten;");
  await expect(page.getByTestId("playground-code-save-toast")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+s");

  await expect(page.getByTestId("playground-code-save-toast")).toContainText("保存しました");
  await expect(page.getByTestId("playground-code-sql-result")).toContainText("answer");
  await expect(page.getByTestId("playground-code-sql-result")).not.toContainText("rewritten");
});

test.describe("保存できないとき", () => {
  test("一時的な失敗は、もう一度試すことを知らせて、書き換えを残す", async ({ page }) => {
    await breakStorage(page, "put");
    await page.goto("/code/?runtimes=sql");
    await sqlContent(page).focus();
    await page.keyboard.type("-- kept");
    await page.keyboard.press("ControlOrMeta+s");

    await expect(pageBody(page)).toContainText("「保存」を押して、もう一度試してください。");
    await expect(sqlContent(page)).toContainText("-- kept");
  });

  test("保存できないブラウザは、理由を知らせて、もう一度試すとは出さない", async ({ page }) => {
    await breakStorage(page, "open");
    await page.goto("/code/?runtimes=sql");
    await sqlContent(page).focus();
    await page.keyboard.press("ControlOrMeta+s");

    await expect(pageBody(page)).toContainText("このブラウザでは保存できません。");
    await expect(pageBody(page)).not.toContainText("もう一度試してください");
  });
});
