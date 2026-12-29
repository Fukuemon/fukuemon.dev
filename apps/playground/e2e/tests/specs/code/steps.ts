import type { Page } from "@playwright/test";

import { DATABASE_READY_TIMEOUT_MS } from "../../fixtures/timeouts";

/**
 * SQL だけの画面の DB の準備が終わるまで待つ。テーブルの一覧は、初期データの SQL が終わった後に DB から読む。
 *
 * @param page - 広い配置で SQL だけの画面を開いたページ。狭い配置はテーブルの一覧を初めは出さない
 * @returns テーブルの一覧に `users` が出ると解決する
 * @example
 * await page.goto("/code/?runtimes=sql");
 * await waitForDatabase(page);
 */
export const waitForDatabase = (page: Page) =>
  page
    .getByTestId("playground-code-table-name-users")
    .waitFor({ timeout: DATABASE_READY_TIMEOUT_MS });
