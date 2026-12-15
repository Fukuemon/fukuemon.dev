// constraint: 字幕はシナリオ S3「ナビからビューアーを開き 3 ペインを連動させる」の文と同じにし、直すときは docs/verification/459/index.md も直す
import { expect, test } from "@playwright/test";
import { check, intro, step } from "@fukuemon/e2e/caption";

import { viewerLink } from "../../../selectors/zensical";

// constraint: ビューアーは上端に状態と幅の操作欄を持つので、字幕を下に出す
const BOTTOM = { position: "bottom" } as const;

test("S3 ナビからビューアーを開き 3 ペインを連動させる", async ({ page }) => {
  await step(
    page,
    "前提 組み立てたドキュメントサイトで、画面仕様書の規約のページを開いている",
    async () => {
      await page.goto("/screens/rules/");
    },
    BOTTOM,
  );
  await intro(
    page,
    "画面仕様書のナビから 3 ペインビューアーを開き、\n左の一覧、中央の画像、右の詳細が連動する",
  );

  await step(
    page,
    "もし サイドバーの「ビューアー」を押す",
    async () => {
      await viewerLink(page).click();
    },
    BOTTOM,
  );
  await check(
    page,
    "ならば 3 ペインビューアーが開き、左の一覧に画面 7 件とダイアログ 6 件が並ぶ",
    async () => {
      await expect(page.getByTestId("screen-tree")).toBeVisible();
      await expect(page.getByTestId(/^tree-screen-/)).toHaveCount(7);
      await expect(page.getByTestId(/^tree-dialog-/)).toHaveCount(6);
      await expect(page.getByTestId("right-pane")).toBeVisible();
    },
    BOTTOM,
  );

  await step(
    page,
    "もし 左の一覧で「記事の詳細」を押す",
    async () => {
      await page.getByTestId("tree-screen-article-detail").click();
    },
    BOTTOM,
  );
  await check(
    page,
    "ならば 中央に記事の詳細の画像とホットスポットが出る",
    async () => {
      await expect(page.getByTestId("snapshot-image")).toHaveAttribute(
        "src",
        "snapshots/article-detail/initial.desktop.png",
      );
      await expect(page.getByTestId("snapshot-image")).not.toHaveJSProperty("naturalWidth", 0);
      await expect(page.getByTestId(/^hotspot-\d+$/)).toHaveCount(6);
    },
    BOTTOM,
  );

  await step(
    page,
    "もし 中央のホットスポットを 1 つ押す",
    async () => {
      await page.getByTestId("hotspot-1").click();
    },
    BOTTOM,
  );
  await step(
    page,
    "(撮影のため、右のペインを押した要素の詳細まで送る)",
    async () => {
      await page.getByTestId("detail-element-1").scrollIntoViewIfNeeded();
    },
    BOTTOM,
  );
  await check(
    page,
    "ならば 右のペインに押した要素の名前と要素 ID が出る",
    async () => {
      const detail = page.getByTestId("detail-element-1");
      await expect(detail).toHaveClass(/is-selected/);
      await expect(detail).toHaveAttribute("data-element-name", "公開日と更新日");
      await expect(detail).toContainText("公開日と更新日");
      await expect(detail).toContainText("article-detail-dates");
      await expect(detail).toBeVisible();
    },
    BOTTOM,
  );
});
