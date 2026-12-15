// constraint: 字幕はシナリオ S6「手元の仕様パネルの編集欄」の文と同じにし、直すときは docs/verification/459/index.md も直す
// constraint: 配信の違いは BASE_URL で渡し、/catalog/ を含む BASE_URL でも開けるよう、goto には / で始めない相対のパスを渡す
import { expect, test, type Page } from "@playwright/test";

import { check, intro, step } from "../../../fixtures/caption";

const STORY = "?path=/story/画面-記事--article";
const ELEMENT = "記事タイトル";

const panel = (page: Page) => page.locator("#storybook-panel-root");
const preview = (page: Page) => page.frameLocator("#storybook-preview-iframe");

test("S6 手元の仕様パネルの編集欄", async ({ page }) => {
  await step(
    page,
    "前提 手元で storybook を起動し、「画面/記事」の「記事」の Story を開いている",
    async () => {
      await page.goto(STORY);
      await expect(preview(page).getByTestId("article-detail-title")).toBeVisible();
    },
  );
  await intro(
    page,
    "手元の storybook dev の仕様パネルで Story の要素を選ぶと、\n公開のビルドの表示に加えて、振る舞いの文の編集欄が出る",
  );

  await step(page, "もし 下のパネルの「画面仕様」タブを開く", async () => {
    await page.getByRole("tab", { name: "画面仕様" }).click();
    await expect(panel(page).getByRole("button", { name: "選択", exact: true })).toBeVisible();
  });
  await step(page, "かつ 「選択」を押し、Story の記事の題を押す", async () => {
    await panel(page).getByRole("button", { name: "選択", exact: true }).click();
    await expect(panel(page).getByRole("button", { name: "選択", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // constraint: 「選択」の後はプレビューの全面を選択の層(#screens-panel-layer)が覆い、要素への click は層に遮られるので、要素の中心の座標を押す(packages/ui/.storybook/screens-panel/preview.ts)
    const title = preview(page).getByTestId("article-detail-title");
    await title.scrollIntoViewIfNeeded();
    const box = await title.boundingBox();
    if (box === null) throw new Error("記事の題の位置を取れない");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  });

  await check(
    page,
    "ならば 仕様パネルで記事の題の行が選ばれ、画像の枠と振る舞いの文が出る",
    async () => {
      await expect(panel(page).getByRole("button", { name: ELEMENT, exact: true })).toHaveAttribute(
        "aria-current",
        "true",
      );
      await expect(panel(page).locator(`[data-screens-panel-element="${ELEMENT}"]`)).toContainText(
        "記事の見出し",
      );
      await expect(panel(page).locator("[data-screens-panel-box]")).toBeVisible();
    },
  );
  await check(page, "かつ 振る舞いの文の編集欄が出る", async () => {
    // constraint: 仕様書の Markdown を変えないため、編集欄に書き込まず、ファイルも選ばない
    await panel(page).locator("[data-screens-panel-editor]").scrollIntoViewIfNeeded();
    await expect(panel(page).locator("[data-screens-panel-editor]")).toBeVisible();
    await expect(panel(page).getByRole("heading", { name: "振る舞いの文の編集" })).toBeVisible();
  });
});
