import { type BrowserContext, expect, type Page } from "@playwright/test";

import { sqlContent } from "../selectors/code-page";
import { DATABASE_READY_TIMEOUT_MS } from "./timeouts";

/** DB を使う Node の教材の ID。保存する DB を開く。 */
const PROJECT_ID = "intro/tabs";

/** 確認を出さない戻しが確定して、確認のダイアログに替わるまで待つ上限（ms）。 */
const PENDING_RESET_TIMEOUT_MS = 20_000;

const PROJECT = {
  tool: "node",
  version: "1",
  files: { "index.js": "console.log(1);\n" },
  open: "index.js",
  start: [{ command: "node", args: ["index.js"], name: "server" }],
  database: true,
  initialSql: "create table items (name text); insert into items values ('initial-row');",
};

/** context のページに、DB を使う教材の JSON を返す。 */
export const serveTabsProject = (context: BrowserContext) =>
  context.route(`**/playground-projects/${PROJECT_ID}.json`, (route) =>
    route.fulfill({ headers: { "Access-Control-Allow-Origin": "*" }, json: PROJECT }),
  );

/** 教材の画面を開くパス。 */
export const tabsProjectPath = (runtimes: "sql" | "node,sql") =>
  `/code/?project=${PROJECT_ID}&runtimes=${runtimes}`;

/** 教材の DB の SQL だけの画面を、同じ context の新しいタブで開く。 */
export const openSqlTab = async (context: BrowserContext) => {
  const page = await context.newPage();
  await page.goto(tabsProjectPath("sql"));
  return page;
};

export const sqlResultOf = (page: Page) => page.getByTestId("playground-code-sql-result");

/** SQL の結果の欄に text が出るまで、DB の準備を待てる長さで待つ。 */
export const waitForSqlResult = async (page: Page, text: string) => {
  await expect(sqlResultOf(page)).toContainText(text, { timeout: DATABASE_READY_TIMEOUT_MS });
};

const runSqlIn = async (page: Page, sql: string) => {
  await sqlContent(page).fill(sql);
  await page.keyboard.press("ControlOrMeta+Enter");
};

/** 行の一覧を実行し、初期データの行が出るまで待つ。 */
export const listRows = async (page: Page) => {
  await runSqlIn(page, "select name from items order by name");
  await expect(sqlResultOf(page)).toContainText("initial-row", {
    timeout: DATABASE_READY_TIMEOUT_MS,
  });
};

/** 実行のボタンが読み込み中でなくなるまで待つ。実行の間に押した実行は無視されるためである。 */
const waitForRunIdle = async (page: Page) => {
  await expect(page.getByTestId("playground-code-run")).not.toHaveAttribute("aria-busy", "true");
};

/** DB のロックが断られた回数を、ここから数える。 */
const countLockRefusals = (page: Page) =>
  page.evaluateHandle(() => {
    const refusals = { count: 0 };
    const request = navigator.locks.request.bind(navigator.locks);
    Object.assign(navigator.locks, {
      request: (name: string, options: LockOptions, callback: (lock: Lock | null) => unknown) =>
        request(name, options, (lock) => {
          if (lock === null) refusals.count += 1;
          return callback(lock);
        }),
    });
    return refusals;
  });

/** 別のタブが DB を使う page で SQL を実行し、この実行がロックを断られて終わるまで待つ。 */
export const runRefusedSql = async (page: Page, sql: string) => {
  // constraint: 理由の文はページを開いた時点から出るので、この実行が断られたことは、ロックの要求で確かめる
  const refusals = await countLockRefusals(page);
  await runSqlIn(page, sql);
  await expect.poll(() => refusals.evaluate(({ count }) => count)).toBeGreaterThan(0);
  await waitForRunIdle(page);
};

/** 教材の DB のロックを、どのタブも持たなくなるまで待つ。タブを閉じても、ロックはすぐには返らない。 */
export const waitForDatabaseReleased = async (page: Page) => {
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const { held = [] } = await navigator.locks.query();
        return held.filter(({ name }) => name?.startsWith("fukuemon-sql-runtime:")).length;
      }),
    )
    .toBe(0);
};

export const addRow = async (page: Page, name: string) => {
  await runSqlIn(page, `insert into items values ('${name}') returning name`);
  await expect(sqlResultOf(page)).toContainText(name, { timeout: DATABASE_READY_TIMEOUT_MS });
};

/** 結果の欄の「このタブで使う」を押し、切り替わるまで待つ。 */
export const takeOverIn = async (page: Page) => {
  const button = page.getByTestId("playground-code-sql-takeover");
  await button.click();
  await expect(button).toHaveCount(0, { timeout: DATABASE_READY_TIMEOUT_MS });
};

const chooseReset = async (page: Page) => {
  await page.getByTestId("playground-code-menu").click();
  await page.getByTestId("playground-code-menu-reset").click();
};

export const confirmReset = async (page: Page) => {
  await chooseReset(page);
  await page.getByTestId("playground-code-reset-dialog-submit").click();
};

/** 確認を出さない戻しを始め、確認のダイアログに替わるまで待つ。 */
export const resetUntilConfirm = async (page: Page) => {
  await chooseReset(page);
  await expect(page.getByTestId("playground-code-reset-dialog")).toBeVisible({
    timeout: PENDING_RESET_TIMEOUT_MS,
  });
};
