import { expect, type FrameLocator, type Locator, type Page } from "@playwright/test";

import {
  erDrawing,
  erTableName,
  sqlNotRunLines,
  sqlResult,
  sqlResultRows,
} from "../selectors/code-page";

const DATABASE_TIMEOUT_MS = 20_000;

/** SQL の結果の表に、行が出るまで待つ。 */
export const waitForSqlRows = (page: Page) =>
  expect(sqlResultRows(page)).not.toHaveCount(0, { timeout: DATABASE_TIMEOUT_MS });

/** ER 図が横長（テーブルが横に並ぶ）か縦長かになるまで待つ。 */
export const expectErDirection = (page: Page | FrameLocator, direction: "横" | "縦") =>
  expect
    .poll(
      async () => {
        const box = await erDrawing(page).boundingBox();
        if (!box) return undefined;
        return box.width > box.height ? "横" : "縦";
      },
      { timeout: DATABASE_TIMEOUT_MS },
    )
    .toBe(direction);

/** ER 図に、そのテーブルが出るまで待つ。 */
export const expectErTable = (page: Page | FrameLocator, name: string) =>
  expect(erTableName(page, name)).toBeVisible({ timeout: DATABASE_TIMEOUT_MS });

/**
 * 実行する前の 2 行が、結果の欄の中央に、同じ大きさと色で出ることを確かめる。
 * 欄の下端に帯が重なるときは bar を渡し、帯より上の範囲の中央を基準にする。
 */
export const expectNotRunGuide = async (
  page: Page | FrameLocator,
  button: string,
  bar?: Locator,
) => {
  const lines = sqlNotRunLines(page);
  // constraint: PGlite の読み込みの間は案内が出ないので、読み込みを待つ
  await expect(lines).toHaveText(
    ["まだ実行していません", `「${button}」を押すと、ここに結果が出ます。`],
    { timeout: DATABASE_TIMEOUT_MS },
  );
  const styles = await lines.evaluateAll((elements) =>
    elements.map((element) => {
      const { color, fontSize } = getComputedStyle(element);
      return `${color} ${fontSize}`;
    }),
  );
  expect(new Set(styles).size).toBe(1);
  await expect(async () => {
    const outer = await sqlResult(page).boundingBox();
    const first = await lines.first().boundingBox();
    const last = await lines.last().boundingBox();
    const barBox = await bar?.boundingBox();
    if (!outer || !first || !last || barBox === null) throw new Error("案内が出ていない");
    const bottom = Math.min(outer.y + outer.height, barBox?.y ?? Number.POSITIVE_INFINITY);
    expect(first.x + first.width / 2 - (outer.x + outer.width / 2)).toBeCloseTo(0, 0);
    const middle = (first.y + last.y + last.height) / 2;
    expect(Math.abs(middle - (outer.y + bottom) / 2)).toBeLessThanOrEqual(1);
  }).toPass();
};
