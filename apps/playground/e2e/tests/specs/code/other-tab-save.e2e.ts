import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

import { fakeRuntimeBackend } from "../../fixtures/code-page";
import { openEmbeddedSql } from "../../fixtures/embedded";
import { editorContent, sqlContent, treeItem } from "../../selectors/code-page";
import { waitForDatabase } from "./steps";

const SAMPLE = "/code/?runtimes=node&sample=hono";
const SQL_ONLY = "/code/?runtimes=sql";

const openSample = async (page: Page) => {
  await fakeRuntimeBackend(page);
  await page.goto(SAMPLE);
  await expect(editorContent(page)).toBeVisible();
};

const editFile = async (page: Page, name: string, text: string) => {
  await treeItem(page, name).click();
  await editorContent(page).focus();
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.type(text);
  await expect(editorContent(page)).toContainText(text);
};

const saveWithKeys = (page: Page) => page.keyboard.press("ControlOrMeta+s");

/** 先のタブが books.js を保存し、後のタブが data.js を変えて、知らせを出した状態を作る。 */
const conflictedTabs = async (first: Page, second: Page) => {
  await openSample(first);
  await openSample(second);
  await editFile(first, "books.js", "// first tab");
  await saveWithKeys(first);
  await expect(first.getByTestId("playground-code-save-toast")).toBeVisible();
  await editFile(second, "data.js", "// second tab");
  await saveWithKeys(second);
  await expect(second.getByTestId("playground-code-toast")).toContainText(
    "別のタブで変更されています",
  );
};

const openDialog = async (page: Page) => {
  await page.getByTestId("playground-code-toast-action").click();
  const dialog = page.getByTestId("playground-code-other-tab-dialog");
  await expect(dialog).toBeVisible();
  // constraint: 表示のアニメーションの途中は色が薄く、axe がコントラストの違反にするので、終わるまで待つ
  await dialog.evaluate((element) =>
    Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)),
  );
};

const reopenedFile = async (page: Page, name: string) => {
  await openSample(page);
  await treeItem(page, name).click();
  return editorContent(page);
};

test("別のタブが保存した後は、保存せずに知らせる。知らせとダイアログに axe の違反が無い", async ({
  context,
  page: first,
}) => {
  const second = await context.newPage();
  await conflictedTabs(first, second);

  expect((await new AxeBuilder({ page: second }).analyze()).violations).toStrictEqual([]);
  await openDialog(second);
  expect((await new AxeBuilder({ page: second }).analyze()).violations).toStrictEqual([]);
  await second.getByTestId("playground-code-other-tab-later").click();

  await expect(await reopenedFile(await context.newPage(), "books.js")).toContainText(
    "// first tab",
  );
});

test("「このタブの変更を残す」は、このタブの中身で置き換える", async ({ context, page: first }) => {
  const second = await context.newPage();
  await conflictedTabs(first, second);
  await openDialog(second);

  await second.getByTestId("playground-code-other-tab-keep").click();

  await expect(second.getByTestId("playground-code-save-status")).toContainText("保存済み");
  await expect(second.getByTestId("playground-code-menu")).toBeFocused();
  await expect(await reopenedFile(await context.newPage(), "data.js")).toContainText(
    "// second tab",
  );
});

test("「別のタブの変更を読み込む」は、読み込み直して別のタブの中身を出す", async ({
  context,
  page: first,
}) => {
  const second = await context.newPage();
  await conflictedTabs(first, second);
  await openDialog(second);

  await second.getByTestId("playground-code-other-tab-load").click();

  await expect(second.getByTestId("playground-code-other-tab-dialog")).toBeHidden();
  await treeItem(second, "books.js").click();
  await expect(editorContent(second)).toContainText("// first tab");
});

test("別のタブが保存した後の「初期の状態に戻す」は、確認してから消す", async ({
  context,
  page: first,
}) => {
  await openSample(first);
  await editFile(first, "data.js", "// before");
  await saveWithKeys(first);
  await expect(first.getByTestId("playground-code-save-toast")).toBeVisible();
  const second = await context.newPage();
  await second.clock.install();
  await openSample(second);
  await editFile(first, "books.js", "// first tab");
  await saveWithKeys(first);
  await expect(first.getByTestId("playground-code-save-status")).toContainText("保存済み");

  // constraint: 時計を止めて、5 秒後の確定で出る確認を、押した直後の確認と取り違えないようにする
  await second.clock.pauseAt(new Date(Date.now() + 60_000));
  await second.getByTestId("playground-code-menu").click();
  await second.getByTestId("playground-code-menu-reset").click();

  await expect(second.getByTestId("playground-code-reset-dialog")).toBeVisible();
  await expect(second.getByTestId("playground-code-reset-dialog")).toContainText(
    "別のタブで保存した変更も消えます。",
  );
  await second.getByTestId("playground-code-reset-dialog-cancel").click();
  await second.clock.resume();
  await expect(await reopenedFile(await context.newPage(), "books.js")).toContainText(
    "// first tab",
  );
});

test("SQL だけの画面でも、後のタブは保存せずに知らせる", async ({ context, page: first }) => {
  const second = await context.newPage();
  await first.goto(SQL_ONLY);
  await second.goto(SQL_ONLY);
  await sqlContent(first).focus();
  await first.keyboard.type("-- first tab");
  await saveWithKeys(first);
  await expect(first.getByTestId("playground-code-save-toast")).toBeVisible();

  await sqlContent(second).focus();
  await second.keyboard.type("-- second tab");

  await openDialog(second);
  expect((await new AxeBuilder({ page: second }).analyze()).violations).toStrictEqual([]);
  await second.getByTestId("playground-code-other-tab-load").click();
  await expect(sqlContent(second)).toContainText("-- first tab");
});

test("記事の枠の「別のタブの変更を読み込む」は、枠だけを読み込み直す", async ({
  context,
  page: first,
}) => {
  const second = await context.newPage();
  const firstFrame = await openEmbeddedSql(first);
  const secondFrame = await openEmbeddedSql(second);
  await sqlContent(firstFrame).focus();
  await first.keyboard.type("-- first tab");
  await saveWithKeys(first);
  await expect(firstFrame.getByTestId("playground-code-save-toast")).toBeVisible();
  await second.evaluate(() => {
    document.body.dataset["kept"] = "true";
  });

  await sqlContent(secondFrame).focus();
  await second.keyboard.type("-- second tab");
  await secondFrame.getByTestId("playground-code-toast-action").click();
  await secondFrame.getByTestId("playground-code-other-tab-load").click();

  await expect(sqlContent(secondFrame)).toContainText("-- first tab");
  expect(await second.evaluate(() => document.body.dataset["kept"])).toBe("true");
});

test("「初期の状態に戻す」の確認は、Enter を押し続けても、足した文の後には確定しない。1 回ずつ押した Enter と Space では確定する", async ({
  context,
  page: first,
}) => {
  await first.goto(SQL_ONLY);
  await waitForDatabase(first);
  await sqlContent(first).focus();
  await first.keyboard.press("ControlOrMeta+a");
  await first.keyboard.type("create table held_key_check (a int)");
  await first.keyboard.press("ControlOrMeta+Enter");
  await expect(first.getByTestId("playground-code-table-name-held_key_check")).toBeVisible();
  const dialog = first.getByTestId("playground-code-reset-dialog");
  const confirm = first.getByTestId("playground-code-reset-dialog-submit");
  await first.getByTestId("playground-code-menu").click();
  await first.getByTestId("playground-code-menu-reset").click();
  await expect(dialog).toBeVisible();
  const second = await context.newPage();
  await second.goto(SQL_ONLY);
  await sqlContent(second).focus();
  await second.keyboard.type("-- second tab");
  await saveWithKeys(second);
  await expect(second.getByTestId("playground-code-save-toast")).toBeVisible();

  await confirm.focus();
  await first.keyboard.down("Enter");
  await expect(dialog).toContainText("別のタブで保存した変更も消えます。");
  await expect(confirm).not.toHaveAttribute("aria-busy", "true");
  // constraint: 離さずにもう一度 down を送ると、keydown の repeat が true になる
  await first.keyboard.down("Enter");
  await first.keyboard.up("Enter");

  await expect(dialog).toBeVisible();
  await confirm.press("Space");
  await expect(dialog).toBeHidden();
});

test("別のタブの変更が無いときは、「初期の状態に戻す」の確認に文を足さない", async ({ page }) => {
  await page.goto(SQL_ONLY);
  await waitForDatabase(page);
  await sqlContent(page).focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("create table other_tab_check (a int)");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByTestId("playground-code-table-name-other_tab_check")).toBeVisible();

  await page.getByTestId("playground-code-menu").click();
  await page.getByTestId("playground-code-menu-reset").click();

  await expect(page.getByTestId("playground-code-reset-dialog")).toBeVisible();
  await expect(page.getByTestId("playground-code-reset-dialog")).not.toContainText(
    "別のタブで保存した変更も消えます。",
  );
});
