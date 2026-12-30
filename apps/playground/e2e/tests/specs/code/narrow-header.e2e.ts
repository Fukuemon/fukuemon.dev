import { expect, type Page, test } from "@playwright/test";

import { fakeRuntimeBackend } from "../../fixtures/code-page";
import { breakStorage, holdStorage } from "../../fixtures/storage";
import { editorContent, pageHeader, sqlContent } from "../../selectors/code-page";

const WIDTHS = [320, 360, 375, 390];

const SCREENS = [
  { name: "Node", url: "/code/", content: editorContent },
  { name: "SQL だけ", url: "/code/?runtimes=sql", content: sqlContent },
];

/** 幅ごとに、ヘッダの高さを読む。右端の操作と、プロジェクトの名前が画面に残ることも確かめる。 */
const headerHeights = async (page: Page) => {
  const heights: number[] = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 740 });
    const header = pageHeader(page);
    await expect(header.getByTestId("playground-code-menu")).toBeInViewport({ ratio: 1 });
    await expect(header.getByTestId("playground-code-sample-menu")).toBeInViewport({ ratio: 1 });
    heights.push((await header.boundingBox())?.height ?? 0);
  }
  return heights;
};

for (const { name, url, content } of SCREENS) {
  test(`狭い配置の ${name} の画面のヘッダは、保存待ちと保存済みで高さが変わらない`, async ({
    page,
  }) => {
    await fakeRuntimeBackend(page);
    await page.setViewportSize({ width: 390, height: 740 });
    await page.goto(url);
    await expect(content(page)).toBeVisible();
    const save = page.getByTestId("playground-code-save");
    await expect(save).toHaveAccessibleDescription("保存済み");
    const saved = await headerHeights(page);
    await holdStorage(page);
    await content(page).focus();
    await page.keyboard.type("-- a");
    await expect(save).toHaveAccessibleDescription("未保存");

    expect(await headerHeights(page)).toStrictEqual(saved);
    expect(new Set(saved).size).toBe(1);
  });

  test(`狭い配置の ${name} の画面のヘッダは、保存の失敗でも高さが変わらない`, async ({ page }) => {
    await fakeRuntimeBackend(page);
    await page.setViewportSize({ width: 390, height: 740 });
    await page.goto(url);
    await expect(content(page)).toBeVisible();
    const save = page.getByTestId("playground-code-save");
    await expect(save).toHaveAccessibleDescription("保存済み");
    const saved = await headerHeights(page);
    await breakStorage(page, "put");
    await page.reload();
    await content(page).focus();
    await page.keyboard.type("-- a");
    await page.keyboard.press("ControlOrMeta+s");
    await expect(save).toHaveAccessibleDescription("保存できませんでした");

    expect(await headerHeights(page)).toStrictEqual(saved);
  });
}
