import { expect, test } from "@playwright/test";

import { openEmbeddedSql } from "../../fixtures/embedded";
import { documentRoot, sqlContent } from "../../selectors/code-page";

test("単独の画面は、文書の根に overscroll-behavior-y を指定しない", async ({ page }) => {
  await page.goto("/code/?runtimes=sql");
  await expect(sqlContent(page)).toBeVisible();

  await expect(documentRoot(page)).toHaveCSS("overscroll-behavior-y", "auto");
});

test("記事の枠は、縦の払いを枠の外へ伝えない指定を文書の根に持つ", async ({ page }) => {
  const frame = await openEmbeddedSql(page);
  await expect(sqlContent(frame)).toBeVisible();

  await expect(documentRoot(frame)).toHaveCSS("overscroll-behavior-y", "contain");
  await expect(documentRoot(frame)).toHaveCSS("overscroll-behavior-x", "auto");
});
