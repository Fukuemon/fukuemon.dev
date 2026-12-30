import { expect, type Locator } from "@playwright/test";

import { DATABASE_READY_TIMEOUT_MS } from "./timeouts";

/**
 * DB の準備を待つ、SQL の入力欄か結果の表が出るまで待つ。
 *
 * @param target - 出るのを待つ要素
 * @returns 要素が見えると解決する
 * @example
 * await waitForSql(sqlContent(page));
 */
export const waitForSql = (target: Locator) =>
  expect(target).toBeVisible({ timeout: DATABASE_READY_TIMEOUT_MS });
