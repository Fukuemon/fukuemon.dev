import { expect, test, type Page } from "@playwright/test";

import {
  expectErDirection,
  expectNotRunGuide,
} from "../../../../../playground/e2e/tests/fixtures/sql-result";
import { connectRealPlayground } from "../../fixtures/real-playground";
import { barPane, paneBar } from "../../selectors/article-body";
import { frameSqlTopTab, realFrame, realFrameElement } from "../../selectors/real-frame";

const ARTICLE = "/articles/article-elements/playground-sql/";
const SQL = "article-detail-playground-open-sql-orders";

async function openSqlFrame(page: Page, baseURL: string) {
  await connectRealPlayground(page, baseURL);
  await page.goto(`https://fukuemon.dev${ARTICLE}`);
  await page.getByTestId(SQL).click();
  return realFrame(page);
}

const frameHeight = async (page: Page) => (await realFrameElement(page).boundingBox())?.height ?? 0;

test("PC の記事の SQL の枠は、幅が 768px 未満なら ER 図を縦に並べ、案内は「SQL を実行」を指す", async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const frame = await openSqlFrame(page, baseURL ?? "");

  await expectNotRunGuide(frame, "SQL を実行");
  await frameSqlTopTab(frame, "ER 図").click();
  await expectErDirection(frame, "縦");
});

test("PC の記事の広い枠は、ウィンドウの高さが 500px 未満のときだけ ER 図を縦に並べる", async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1600, height: 500 });
  const frame = await openSqlFrame(page, baseURL ?? "");
  await frameSqlTopTab(frame, "ER 図").click();

  await expectErDirection(frame, "横");
  expect(await frameHeight(page)).toBeLessThan(500);

  await page.setViewportSize({ width: 1600, height: 499 });
  await expectErDirection(frame, "縦");

  await page.setViewportSize({ width: 1600, height: 500 });
  await expectErDirection(frame, "横");
});

test("スマホの記事とつながった SQL の枠の案内は、「実行」を指す", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  const frame = await openSqlFrame(page, baseURL ?? "");
  await expect(barPane(page, "preview")).toBeVisible();
  await barPane(page, "preview").click();

  await expectNotRunGuide(frame, "実行", paneBar(page));
});
