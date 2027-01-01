import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { fakeRuntimeBackend } from "../../fixtures/code-page";
import {
  addRow,
  confirmReset,
  listRows,
  openSqlTab,
  resetUntilConfirm,
  runRefusedSql,
  serveTabsProject,
  sqlResultOf,
  tabsProjectPath,
  takeOverIn,
  waitForDatabaseReleased,
  waitForSqlResult,
} from "../../fixtures/database-tabs";
import {
  editorContent,
  erPane,
  erTab,
  noticeCount,
  noticePanel,
  sqlContent,
} from "../../selectors/code-page";

const IN_USE_TITLE = "DB は別のタブで使っています";
const IN_USE_MESSAGE =
  "この教材の DB を使えるタブは 1 つだけです。「このタブで使う」を押すと、このタブに切り替えます。別のタブで確定していないトランザクションは取り消されます。";
const REFUSED_INSERT = "insert into items values ('refused-row')";

test.beforeEach(async ({ context }) => {
  // constraint: 1 つのテストで DB を 2 回以上読み込むので、Playwright の既定の上限では、読み込みを待つ間に終わる
  test.slow();
  await serveTabsProject(context);
});

test("先のタブが DB を使う間は、後のタブの SQL と戻す操作が失敗し、先のタブの行が残る", async ({
  context,
}) => {
  const first = await openSqlTab(context);
  await addRow(first, "added-row");
  const second = await openSqlTab(context);

  await waitForSqlResult(second, IN_USE_MESSAGE);
  await runRefusedSql(second, REFUSED_INSERT);
  await expect(sqlResultOf(second)).toContainText(IN_USE_MESSAGE);
  await listRows(first);
  await expect(sqlResultOf(first)).toContainText("added-row");
  await expect(sqlResultOf(first)).not.toContainText("refused-row");

  await confirmReset(second);
  await expect(second.getByTestId("playground-code-toast")).toContainText(
    "初期の状態に戻せませんでした",
  );
  await expect(second.getByTestId("playground-code-toast")).toContainText(
    "この教材の DB を別のタブで使っているため、消せません。",
  );
  await first.close();
  await second.close();

  const reopened = await openSqlTab(context);
  await listRows(reopened);
  await expect(sqlResultOf(reopened)).toContainText("added-row");
  await expect(sqlResultOf(reopened)).not.toContainText("refused-row");
});

test("先のタブを閉じた後は、残ったタブで次に実行した SQL から使える", async ({ context }) => {
  const first = await openSqlTab(context);
  await addRow(first, "added-row");
  const second = await openSqlTab(context);
  await waitForSqlResult(second, IN_USE_MESSAGE);
  await runRefusedSql(second, REFUSED_INSERT);

  await first.close();
  await waitForDatabaseReleased(second);

  await listRows(second);
  await expect(sqlResultOf(second)).toContainText("added-row");
  await expect(sqlResultOf(second)).not.toContainText("refused-row");
  await expect(second.getByTestId("playground-code-tables")).toContainText("items");
  await expect(noticeCount(second).filter({ hasText: IN_USE_TITLE })).toHaveCount(0);
});

test("タブが 1 つのときは、戻すと DB が初期データになる", async ({ context }) => {
  const page = await openSqlTab(context);
  await addRow(page, "added-row");

  await confirmReset(page);
  await expect(sqlContent(page)).not.toContainText("added-row");

  await listRows(page);
  await expect(sqlResultOf(page)).not.toContainText("added-row");
});

test("DB を開いていないタブで戻すと、別のタブが足した行を消す前に確認を出す", async ({
  context,
}) => {
  const second = await context.newPage();
  await fakeRuntimeBackend(second);
  await second.goto(tabsProjectPath("node,sql"));
  await editorContent(second).focus();
  await second.keyboard.type("// edited");
  await second.keyboard.press("ControlOrMeta+s");
  await expect(second.getByTestId("playground-code-save-status")).toContainText("保存済み");

  const first = await openSqlTab(context);
  await addRow(first, "added-row");
  await first.close();

  await resetUntilConfirm(second);
  await expect(editorContent(second)).toContainText("// edited");
  await second.close();

  const reopened = await openSqlTab(context);
  await listRows(reopened);
  await expect(sqlResultOf(reopened)).toContainText("added-row");
});

test("後のタブは、結果、テーブルの一覧、ER 図、お知らせに理由を出す。axe の違反が無い", async ({
  context,
}) => {
  const first = await openSqlTab(context);
  await addRow(first, "added-row");
  const second = await openSqlTab(context);

  await waitForSqlResult(second, IN_USE_TITLE);
  await expect(sqlResultOf(second)).toContainText(IN_USE_MESSAGE);
  await expect(second.getByTestId("playground-code-tables")).toContainText(
    "DB を別のタブで使っているため、テーブルを読めません。",
  );
  expect((await new AxeBuilder({ page: second }).analyze()).violations).toStrictEqual([]);

  await erTab(second).click();
  await expect(erPane(second)).toContainText("DB を別のタブで使っているため、ER 図を読めません。");

  await sqlContent(second).fill("select 2");
  await second.keyboard.press("ControlOrMeta+s");
  // constraint: 時刻の無い「保存済み」は編集の前から出るので、時刻の付いた表示を待つ
  await expect(second.getByTestId("playground-code-save-status")).toContainText(/保存済み \d/);

  await noticeCount(second).click();
  await expect(noticePanel(second)).toContainText(IN_USE_TITLE);
  await expect(noticePanel(second)).toContainText(IN_USE_MESSAGE);
  await noticePanel(second).evaluate((panel) =>
    Promise.all(panel.getAnimations({ subtree: true }).map((animation) => animation.finished)),
  );
  expect((await new AxeBuilder({ page: second }).analyze()).violations).toStrictEqual([]);

  await second.reload();
  await expect(sqlContent(second)).toContainText("select 2");
});

test("「このタブで使う」で切り替えて戻した後も、両方のタブの行が残る", async ({ context }) => {
  const first = await openSqlTab(context);
  await addRow(first, "first-row");
  const second = await openSqlTab(context);
  await waitForSqlResult(second, IN_USE_TITLE);

  await takeOverIn(second);
  await expect(sqlContent(second)).toBeFocused();
  await addRow(second, "second-row");
  await expect(sqlResultOf(first)).toContainText("DB を別のタブに切り替えました");

  await takeOverIn(first);
  await listRows(first);
  await expect(sqlResultOf(first)).toContainText("first-row");
  await expect(sqlResultOf(first)).toContainText("second-row");
  await expect(sqlResultOf(second)).toContainText("DB を別のタブに切り替えました");
});
