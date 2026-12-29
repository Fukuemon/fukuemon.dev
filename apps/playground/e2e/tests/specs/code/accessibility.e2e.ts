import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { fakeRuntimeBackend } from "../../fixtures/code-page";
import { recordDatabaseTiming } from "../../fixtures/database-timing";
import { openEmbeddedNode } from "../../fixtures/embedded";
import { editorContent, sqlContent, terminalTab } from "../../selectors/code-page";
import { waitForDatabase } from "./steps";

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
  await recordDatabaseTiming(page);
  await page.goto("/code/?runtimes=sql");
  await expect(sqlContent(page)).toBeVisible();
  await waitForDatabase(page);
  await expect(page.getByTestId("playground-code-table-name-users")).toBeVisible();

  expect((await new AxeBuilder({ page }).analyze()).violations).toStrictEqual([]);
});

test("記事の枠の起動前の案内に、axe の違反が無い", async ({ page }) => {
  await fakeRuntimeBackend(page);
  const frame = await openEmbeddedNode(page);
  await terminalTab(frame).click();
  await expect(frame.getByTestId("playground-code-terminal")).toContainText(
    "文字を入力すると、実行環境を起動します。",
  );

  expect((await new AxeBuilder({ page }).analyze()).violations).toStrictEqual([]);
});
