import { expect, type Page, test } from "@playwright/test";

import { fakeRuntimeBackend } from "../../fixtures/code-page";
import { editorContent, sqlContent } from "../../selectors/code-page";

const resetFromMenu = async (page: Page) => {
  await page.getByTestId("playground-code-menu").click();
  await page.getByTestId("playground-code-menu-reset").click();
  await expect(page.getByTestId("playground-code-undo")).toBeVisible();
};

const save = async (page: Page) => {
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByTestId("playground-code-save-status")).toContainText("保存済み");
};

test("Node の画面は、「取り消す」が出ている間に読み込み直すと、戻す前の内容が出る", async ({
  page,
}) => {
  await fakeRuntimeBackend(page);
  await page.goto("/code/");
  await editorContent(page).focus();
  await page.keyboard.type("// edited");
  await save(page);

  await resetFromMenu(page);
  await expect(editorContent(page)).not.toContainText("// edited");
  await page.reload();

  await expect(editorContent(page)).toContainText("// edited");
});

test("SQL の画面は、「取り消す」が出ている間に読み込み直すと、戻す前の SQL が出る", async ({
  page,
}) => {
  await page.goto("/code/?runtimes=sql");
  await sqlContent(page).focus();
  await page.keyboard.type("-- edited");
  await save(page);

  await resetFromMenu(page);
  await expect(sqlContent(page)).not.toContainText("-- edited");
  await page.reload();

  await expect(sqlContent(page)).toContainText("-- edited");
});
