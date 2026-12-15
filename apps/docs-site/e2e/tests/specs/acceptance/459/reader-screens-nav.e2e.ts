// constraint: 字幕はシナリオ S1「画面仕様書タブとナビの階層」の文と同じにし、直すときは docs/verification/459/index.md も直す
import { expect, test } from "@playwright/test";
import { check, intro, step } from "@fukuemon/e2e/caption";

import {
  navTab,
  sectionPages,
  sectionToggle,
  sidebar,
  sidebarLinksTo,
  sidebarSection,
} from "../../../selectors/zensical";

test("S1 画面仕様書タブとナビの階層", async ({ page }) => {
  await step(
    page,
    "前提 組み立てたドキュメントサイトで、画面仕様書の規約のページを開いている",
    async () => {
      await page.goto("/screens/rules/");
    },
  );
  await intro(
    page,
    "画面仕様書のタブが 1 つだけあり、\nサイドバーのダイアログが 1 段深い階層に並ぶ",
  );

  await check(page, "ならば 上部のタブに「画面仕様書」が 1 つだけあり、選ばれている", async () => {
    await expect(navTab(page, "画面仕様書")).toHaveCount(1);
    await expect(navTab(page, "画面仕様書")).toHaveClass(/md-tabs__item--active/);
  });
  await check(page, "かつ 「Screens」のタブが無い", async () => {
    await expect(navTab(page, "Screens")).toHaveCount(0);
  });

  const site = sidebarSection(sidebar(page), "サイト");
  const siteDialogs = sidebarSection(site, "ダイアログ");
  await step(page, "もし サイドバーの「サイト」の下の「ダイアログ」を開く", async () => {
    await sectionToggle(site).click();
    await sectionToggle(siteDialogs).click();
  });
  await check(page, "ならば 「表示の設定ダイアログ」が 1 件並ぶ", async () => {
    await expect(sectionPages(siteDialogs)).toHaveText(["表示の設定ダイアログ"]);
    await expect(sectionPages(siteDialogs)).toBeVisible();
  });

  const playground = sidebarSection(sidebar(page), "プレイグラウンド");
  const playgroundDialogs = sidebarSection(playground, "ダイアログ");
  await step(page, "もし サイドバーの「プレイグラウンド」の下の「ダイアログ」を開く", async () => {
    await sectionToggle(playground).click();
    await sectionToggle(playgroundDialogs).click();
  });
  await check(
    page,
    "ならば 確認ダイアログ 4 件と「ファイル移動先選択ダイアログ」が並ぶ",
    async () => {
      await expect(sectionPages(playgroundDialogs)).toHaveText([
        "初期の状態に戻す確認ダイアログ",
        "DB を初期の状態に戻す確認ダイアログ",
        "持続ディスクを消す確認ダイアログ",
        "サンプル切り替え確認ダイアログ",
        "ファイル移動先選択ダイアログ",
      ]);
      await expect(sectionPages(playgroundDialogs).last()).toBeVisible();
    },
  );
  await check(page, "かつ サイドバーに「_template」のページが無い", async () => {
    await expect(sidebarLinksTo(page, "_template")).toHaveCount(0);
  });
});
