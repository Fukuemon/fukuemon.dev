import type { Locator, Page } from "@playwright/test";

import { fakeRuntimeBackend } from "../../fixtures/code-page";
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

/**
 * 偽の実行環境で、コードの画面を開く。
 *
 * @param page - 開くページ
 * @param query - `/code/` の後に付けるクエリ
 * @returns 画面の読み込みが終わると解決する
 * @example
 * await openCode(page, "?runtimes=sql");
 */
export const openCode = async (page: Page, query = "") => {
  await fakeRuntimeBackend(page);
  await page.goto(`/code/${query}`);
};

/**
 * DB の準備を待つ、最初の SQL の結果が出るまで待つ。
 *
 * @param cell - 出るのを待つ結果のセル
 * @returns セルが見えると解決する
 * @example
 * await waitForResult(resultCell(page, "766"));
 */
export const waitForResult = (cell: Locator) =>
  cell.waitFor({ timeout: DATABASE_READY_TIMEOUT_MS });
