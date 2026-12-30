import { expect, test, type Page } from "@playwright/test";

import { fakeRuntimeBackend } from "../../fixtures/code-page";
import { openProjectFrame } from "../../fixtures/connected";
import { expectErDirection, expectErTable, expectNotRunGuide } from "../../fixtures/sql-result";
import { swipe } from "../../fixtures/touch";
import {
  erPane,
  erTab,
  panelTab,
  resultCell,
  sqlContent,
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
  // constraint: hasTouch でないコンテキストは、Linux の CI で指の入力で図が動かない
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
