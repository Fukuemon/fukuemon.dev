import { expect, test, type Page } from "@playwright/test";

import { fakeRuntimeBackend } from "../../fixtures/code-page";
import { openNodeDatabasePage, openProjectFrame } from "../../fixtures/connected";
import { expectErDirection, expectErTable, expectNotRunGuide } from "../../fixtures/sql-result";
import { swipe } from "../../fixtures/touch";
import {
  erPane,
  erTab,
  panelTab,
  resultCell,
  sqlContent,
  sqlInputBody,
  sqlNotRunLines,
  sqlResult,
  sqlResultTab,
  sqlResultTable,
} from "../../selectors/code-page";

const overflow = (page: Page) =>
  erPane(page).evaluate((pane) => ({
    x: pane.scrollWidth - pane.clientWidth,
    y: pane.scrollHeight - pane.clientHeight,
  }));

const offset = (page: Page) =>
  erPane(page).evaluate((pane) => ({ x: pane.scrollLeft, y: pane.scrollTop }));

const openStandalone = async (page: Page, width: number, height: number) => {
  await page.setViewportSize({ width, height });
  await page.goto("/code/?runtimes=sql");
  await expect(sqlContent(page)).toBeVisible();
};

const openErTab = (page: Page) => erTab(page).click();

test("1280×800px の単独の画面では、テーブルを横に並べ、図の全体が送らずに見える", async ({
  page,
}) => {
  await openStandalone(page, 1280, 800);
  await openErTab(page);

  await expectErDirection(page, "横");
  expect(await overflow(page)).toEqual({ x: 0, y: 0 });
});

for (const [width, height] of [
  [390, 664],
  [844, 390],
] as const) {
  test(`${width}×${height}px の単独の画面では、テーブルを縦に並べる`, async ({ page }) => {
    await openStandalone(page, width, height);
    await openErTab(page);

    await expectErDirection(page, "縦");
  });
}

test.describe("指で触れる画面", () => {
  test.use({ hasTouch: true });

  test("図がペインより大きいときは、縮めずに、指、マウス、キーボードで縦と横に送れる", async ({
    page,
  }) => {
    await openStandalone(page, 800, 600);
    await sqlContent(page).fill(
      "create table a_very_long_table_name (id int primary key);\n" +
        "create table another_long_table_name (id int primary key, a int references a_very_long_table_name);\n" +
        "create table yet_another_table_name (id int primary key, b int references another_long_table_name);",
    );
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect(sqlNotRunLines(page)).toHaveCount(0);
    await openErTab(page);
    await expectErTable(page, "yet_another_table_name");

    await expectErDirection(page, "横");
    const size = await overflow(page);
    expect(size.x).toBeGreaterThan(0);
    expect(size.y).toBeGreaterThan(0);
    const scale = await erPane(page).evaluate((pane) => {
      const svg = pane.querySelector("svg");
      return svg ? svg.getBoundingClientRect().width / svg.viewBox.baseVal.width : 0;
    });
    expect(scale).toBeCloseTo(1, 2);

    await erPane(page).focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown");
    await expect.poll(async () => (await offset(page)).x).toBeGreaterThan(0);
    await expect.poll(async () => (await offset(page)).y).toBeGreaterThan(0);

    const reset = () => erPane(page).evaluate((pane) => pane.scrollTo(0, 0));
    await reset();
    await erPane(page).hover();
    await page.mouse.wheel(200, 200);
    await expect.poll(async () => (await offset(page)).x).toBeGreaterThan(0);
    await expect.poll(async () => (await offset(page)).y).toBeGreaterThan(0);

    await reset();
    await swipe(erPane(page), { x: -100, y: 0 });
    await expect.poll(async () => (await offset(page)).x).toBeGreaterThan(0);
    await reset();
    await swipe(erPane(page), { x: 0, y: -100 });
    await expect.poll(async () => (await offset(page)).y).toBeGreaterThan(0);
  });
});

test("単独の画面の実行する前の案内は中央に出て、実行すると消え、結果は欄の上端に出る", async ({
  page,
}) => {
  await openStandalone(page, 1280, 800);
  await expectNotRunGuide(page, "実行");

  await sqlContent(page).fill("select 1 as answer");
  await page.keyboard.press("ControlOrMeta+Enter");

  await expect(resultCell(page, "1").last()).toBeVisible();
  await expect(sqlNotRunLines(page)).toHaveCount(0);
  const outer = await sqlResult(page).boundingBox();
  const table = await sqlResultTable(page).boundingBox();
  expect((table?.y ?? 0) - (outer?.y ?? 0)).toBeLessThan(8);
});

test("390×664px の単独の画面の実行する前の案内は、中央に出る", async ({ page }) => {
  await openStandalone(page, 390, 664);
  await sqlResultTab(page).click();

  await expectNotRunGuide(page, "実行");
});

test("Node と一緒に使う SQL のペインの案内は、「SQL を実行」を指す", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await fakeRuntimeBackend(page);
  const { frame, send } = await openProjectFrame(page, baseURL ?? "", "node-db");
  await send({ type: "connect", version: 1, controlsPanes: false });

  await panelTab(frame, "SQL").click();

  await expectNotRunGuide(frame, "SQL を実行");
});

/** 案内の 2 行の位置と、結果の欄の位置を返す。 */
const notRunBoxes = async (page: Page) => {
  const outer = await sqlResult(page).boundingBox();
  const first = await sqlNotRunLines(page).first().boundingBox();
  const last = await sqlNotRunLines(page).last().boundingBox();
  if (!outer || !first || !last) throw new Error("案内が出ていない");
  return { outer, first, last };
};

const openNodeSql = async (page: Page, height: number, width = 1280) => {
  await page.setViewportSize({ width, height });
  await fakeRuntimeBackend(page);
  await openNodeDatabasePage(page);
  await panelTab(page, "SQL").click();
  await expect(sqlNotRunLines(page)).toHaveCount(2);
};

test("2 行が入らない低さの結果の欄では、案内の 2 つの文を 1 行に並べ、送らずに全体が見える", async ({
  page,
}) => {
  // constraint: 低いペインは幅 36rem 以上で入力欄と結果を左右に並べるので、縦の並びのままになる幅にする
  await openNodeSql(page, 670, 900);

  for (const line of await sqlNotRunLines(page).all()) {
    await expect(line).toBeInViewport({ ratio: 1 });
  }
  const { outer, first, last } = await notRunBoxes(page);
  const lineHeight = await sqlResult(page).evaluate((result) =>
    Number.parseFloat(getComputedStyle(result).lineHeight),
  );
  expect(outer.height).toBeLessThan(2 * lineHeight);
  expect(first.y).toBeCloseTo(last.y, 0);
  expect(first.x + first.width).toBeLessThan(last.x);
  for (const line of [first, last]) {
    expect(line.y).toBeGreaterThanOrEqual(outer.y - 0.5);
    expect(line.y + line.height).toBeLessThanOrEqual(outer.y + outer.height + 0.5);
  }
  expect((first.x + last.x + last.width) / 2 - (outer.x + outer.width / 2)).toBeCloseTo(0, 0);
});

test("高さ 600px の左右に並べた結果の欄では、実行する前の 2 つの文が全部見える", async ({
  page,
}) => {
  await openNodeSql(page, 600);

  await expectNotRunGuide(page, "SQL を実行");
  for (const line of await sqlNotRunLines(page).all()) {
    await expect(line).toBeInViewport({ ratio: 1 });
  }
  const { outer, first, last } = await notRunBoxes(page);
  for (const line of [first, last]) {
    expect(line.y).toBeGreaterThanOrEqual(outer.y - 0.5);
    expect(line.y + line.height).toBeLessThanOrEqual(outer.y + outer.height + 0.5);
  }
  const editor = await sqlInputBody(page).boundingBox();
  expect(outer.x).toBeGreaterThanOrEqual((editor?.x ?? 0) + (editor?.width ?? 0));
});

test("2 行が入る結果の欄では、案内は 2 行のままである", async ({ page }) => {
  await openNodeSql(page, 1000);

  const { first, last } = await notRunBoxes(page);
  expect(last.y).toBeGreaterThanOrEqual(first.y + first.height);
});
