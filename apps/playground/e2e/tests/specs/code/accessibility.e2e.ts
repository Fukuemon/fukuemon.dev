import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { fakeRuntimeBackend } from "../../fixtures/code-page";
import { editorContent, sqlContent } from "../../selectors/code-page";

test("Node の画面とキーの一覧に、axe の違反が無い", async ({ page }) => {
  await fakeRuntimeBackend(page);
  await page.goto("/code/");
  await expect(editorContent(page)).toBeVisible();
  await expect(page.getByTestId("playground-code-save-status")).toContainText("保存済み");

  expect((await new AxeBuilder({ page }).analyze()).violations).toStrictEqual([]);

  await page.getByTestId("playground-code-shortcuts").click();
  await expect(page.getByTestId("playground-code-shortcuts-dialog")).toBeVisible();

  expect((await new AxeBuilder({ page }).analyze()).violations).toStrictEqual([]);
});

test("SQL だけの画面に、axe の違反が無い", async ({ page }) => {
  await page.goto("/code/?runtimes=sql");
  await expect(sqlContent(page)).toBeVisible();
  await expect(page.getByTestId("playground-code-table-name-users")).toBeVisible();

  expect((await new AxeBuilder({ page }).analyze()).violations).toStrictEqual([]);
});
