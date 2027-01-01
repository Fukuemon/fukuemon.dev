import { expect, type Locator, type Page, test } from "@playwright/test";

import { fakeRuntimeBackend } from "../../fixtures/code-page";
import { openNodeDatabasePage } from "../../fixtures/connected";
import { waitForSqlRows } from "../../fixtures/sql-result";
import { waitForSql } from "../../fixtures/sql-wait";
import {
  paneSeparator,
  panelTab,
  sqlContent,
  sqlInputBody,
  sqlResult,
  sqlResultCaption,
  sqlResultRows,
  sqlResultSummary,
  sqlResultText,
  sqlLineOf,
  sqlResultTable,
  sqlRunButton,
  sqlRunRow,
} from "../../selectors/code-page";

const ROWS_SQL = "select * from generate_series(1, 20) as n;";

const boxOf = async (target: Locator) => {
  const box = await target.boundingBox();
  if (!box) throw new Error("要素が出ていない");
  return box;
};

async function openSqlPane(page: Page) {
  await fakeRuntimeBackend(page);
  await openNodeDatabasePage(page);
  await panelTab(page, "SQL").click();
  await waitForSql(sqlContent(page));
}

async function run(page: Page, sql: string) {
  await sqlContent(page).fill(sql);
  await sqlContent(page).press("ControlOrMeta+Enter");
}

/** 結果の欄を送らない状態で、target の全体が欄の中に見える */
const expectInResult = (page: Page, target: Locator) =>
  expect(async () => {
    const outer = await boxOf(sqlResult(page));
    const inner = await boxOf(target);
    expect(inner.y).toBeGreaterThanOrEqual(outer.y - 0.5);
    expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height + 0.5);
  }).toPass();

async function expectRowsReadable(page: Page) {
  await waitForSqlRows(page);
  await expectInResult(page, sqlResultSummary(page));
  await expectInResult(page, sqlResultCaption(page));
  await expectInResult(page, sqlResultRows(page).nth(2));
  const last = sqlResultRows(page).last();
  await last.scrollIntoViewIfNeeded();
  await expectInResult(page, last);
}

for (const height of [600, 700]) {
  test.describe(`高さ ${height}px`, () => {
    test.use({ viewport: { width: 1280, height } });

    test("入力欄の右の結果の欄に、件数と最初の 2 行が見え、残りを送って読めること", async ({
      page,
    }) => {
      await openSqlPane(page);
      await run(page, ROWS_SQL);
      await expectRowsReadable(page);
      const editor = await boxOf(sqlInputBody(page));
      const result = await boxOf(sqlResult(page));
      expect(result.x).toBeGreaterThanOrEqual(editor.x + editor.width);
      await expect(sqlResult(page)).toHaveCSS("border-left-width", "1px");
      expect((await boxOf(sqlResultSummary(page))).x).toBeGreaterThanOrEqual(result.x + 8);
      expect(result.y).toBeCloseTo(editor.y, 0);
      const runRow = await boxOf(sqlRunRow(page));
      expect(result.y + result.height).toBeGreaterThanOrEqual(runRow.y + runRow.height);
    });

    test("SQL のエラーの文が読めること", async ({ page }) => {
      await openSqlPane(page);
      await run(page, "select 1/0;");
      await expectInResult(page, sqlResultText(page, "division by zero"));
    });

    test("複数行の SQL を、入力欄の中で送って全ての行を編集できること", async ({ page }) => {
      await openSqlPane(page);
      const lines = Array.from({ length: 30 }, (_, index) => `${index + 1},`);
      await sqlContent(page).fill(["select", ...lines, "0;"].join("\n"));
      for (const text of ["select", "0;"]) {
        await sqlContent(page).press(
          text === "select" ? "ControlOrMeta+Home" : "ControlOrMeta+End",
        );
        await expect(async () => {
          const outer = await boxOf(sqlInputBody(page));
          const line = await boxOf(sqlLineOf(page, text));
          expect(line.y).toBeGreaterThanOrEqual(outer.y - 0.5);
          expect(line.y + line.height).toBeLessThanOrEqual(outer.y + outer.height + 0.5);
        }).toPass();
      }
    });
  });
}

test.describe("仕切りを動かす、高さ 600px", () => {
  test.use({ viewport: { width: 1280, height: 600 } });

  test("仕切りを一番下まで下げても、入力欄の高さが 3rem 残り、送って実行の行まで見えること", async ({
    page,
  }) => {
    await openSqlPane(page);
    await run(page, ROWS_SQL);
    await waitForSqlRows(page);

    await paneSeparator(page, "ターミナルの高さ").press("End");
    await expect(async () => {
      expect((await boxOf(sqlInputBody(page))).height).toBeGreaterThanOrEqual(47.5);
    }).toPass();
    await sqlInputBody(page).hover();
    await page.mouse.wheel(0, 500);
    await expect(sqlRunButton(page)).toBeInViewport({ ratio: 1 });
  });

  test("仕切りを上げて上下の並びに替わっても、文字、カーソル、フォーカスが残ること", async ({
    page,
  }) => {
    await openSqlPane(page);
    await run(page, ROWS_SQL);
    await waitForSqlRows(page);
    await sqlContent(page).press("End");

    const separator = paneSeparator(page, "ターミナルの高さ");
    await separator.press("Home");
    await expect(async () => {
      const editor = await boxOf(sqlInputBody(page));
      expect((await boxOf(sqlResult(page))).y).toBeGreaterThanOrEqual(editor.y + editor.height);
    }).toPass();
    await expect(separator).toBeFocused();
    await expect(sqlContent(page)).toHaveText(ROWS_SQL);
    await sqlContent(page).focus();
    await page.keyboard.type(" -- ");
    await expect(sqlContent(page)).toHaveText(`${ROWS_SQL} -- `);
  });
});

test.describe("高さ 800px", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("入力欄を縮め、縦の並びのまま件数と最初の 2 行が見えること", async ({ page }) => {
    await openSqlPane(page);
    await run(page, ROWS_SQL);
    await expectRowsReadable(page);
    const editor = await boxOf(sqlInputBody(page));
    expect(editor.height).toBeLessThan(127);
    await expect(sqlResult(page)).toHaveCSS("border-left-width", "0px");
    expect((await boxOf(sqlResult(page))).y).toBeGreaterThanOrEqual(editor.y + editor.height);
  });

  test("仕切りを動かして下のパネルを広げると、入力欄と結果の欄が広がること", async ({ page }) => {
    await openSqlPane(page);
    await run(page, ROWS_SQL);
    await expectRowsReadable(page);
    const separator = paneSeparator(page, "ターミナルの高さ");
    const before = await boxOf(sqlResult(page));

    for (let step = 0; step < 10; step += 1) await separator.press("ArrowUp");
    await expect(async () => {
      expect((await boxOf(sqlInputBody(page))).height).toBeCloseTo(127, 0);
      expect((await boxOf(sqlResult(page))).height).toBeGreaterThan(before.height);
    }).toPass();
  });

  test("並びが左右に替わっても、文字、カーソル、フォーカス、結果が残ること", async ({ page }) => {
    await openSqlPane(page);
    await run(page, ROWS_SQL);
    await expectRowsReadable(page);
    await sqlContent(page).press("End");

    await page.setViewportSize({ width: 1280, height: 600 });
    await expect(async () => {
      const editor = await boxOf(sqlInputBody(page));
      expect((await boxOf(sqlResult(page))).x).toBeGreaterThanOrEqual(editor.x + editor.width);
    }).toPass();
    await expect(sqlContent(page)).toBeFocused();
    await expect(sqlResultTable(page)).toBeAttached();
    await page.keyboard.type(" -- ");
    await expect(sqlContent(page)).toHaveText(`${ROWS_SQL} -- `);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Tab");
    await expect(sqlRunButton(page)).toBeFocused();
  });
});
