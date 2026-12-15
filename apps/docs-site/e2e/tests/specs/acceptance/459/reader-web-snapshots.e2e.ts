// constraint: 字幕はシナリオ S2「apps/web の画面仕様書の画像」の文と同じにし、直すときは docs/verification/459/index.md も直す
import { expect, test } from "@playwright/test";
import { check, intro, step } from "@fukuemon/e2e/caption";

import {
  notCaptured,
  snapshotImages,
  stateBlock,
  stateTabs,
  widthTabs,
} from "../../../selectors/zensical";

const EXAMPLES = [
  {
    no: 1,
    name: "トップの庭",
    path: "/screens/site/top-garden/",
    states: 3,
    notCaptured: [],
    result: "3 つの状態のタブの全てに画像があり、「未撮影」が無い",
  },
  {
    no: 2,
    name: "プレイグラウンド一覧",
    path: "/screens/site/playground-list/",
    states: 1,
    notCaptured: [],
    result: "「初期表示」のタブに画像があり、「未撮影」が無い",
  },
  {
    no: 3,
    name: "404 エラー画面",
    path: "/screens/site/not-found/",
    states: 1,
    notCaptured: [],
    result: "「初期表示」のタブに画像があり、「未撮影」が無い",
  },
  {
    no: 4,
    name: "表示の設定ダイアログ",
    path: "/screens/site/site-settings-dialog/",
    states: 2,
    notCaptured: [],
    result: "2 つの状態のタブの全てに画像があり、「未撮影」が無い",
  },
  {
    no: 5,
    name: "記事の一覧",
    path: "/screens/articles/article-list/",
    states: 2,
    notCaptured: [1],
    result: "「初期表示」に画像があり、「空表示」だけが「未撮影」である",
  },
  {
    no: 6,
    name: "記事の詳細",
    path: "/screens/articles/article-detail/",
    states: 4,
    notCaptured: [3],
    result: "3 つの状態に画像があり、「単発記事」だけが「未撮影」である",
  },
  {
    no: 7,
    name: "シリーズの詳細",
    path: "/screens/articles/series-detail/",
    states: 1,
    notCaptured: [],
    result: "「初期表示」のタブに画像があり、「未撮影」が無い",
  },
];

test("S2 apps/web の画面仕様書の画像", async ({ page }) => {
  for (const example of EXAMPLES) {
    await step(
      page,
      `前提 組み立てたドキュメントサイトで、${example.name}の画面仕様書のページを開いている`,
      async () => {
        // constraint: 画像は「画面」の区画にあり、ページの先頭からは画面の外になるので、区画の見出しの位置で開く
        await page.goto(`${example.path}#画面`);
      },
    );
    if (example.no === 1) {
      await intro(page, "apps/web の 7 件の画面仕様書で、\n作れない 2 状態の外に「未撮影」が無い");
    }

    await step(
      page,
      "もし 「画面」の区画の状態のタブを順に開く\n(撮影のため、状態のタブの中の desktop と mobile の幅のタブも順に開く)",
      async () => {
        for (let i = 0; i < example.states; i++) {
          await stateTabs(page).nth(i).click();
          if (example.notCaptured.includes(i)) continue;
          for (const width of await widthTabs(stateBlock(page, i)).all()) await width.click();
        }
      },
    );

    await check(page, `ならば ${example.result}`, async () => {
      await expect(stateTabs(page)).toHaveCount(example.states);
      for (let i = 0; i < example.states; i++) {
        const block = stateBlock(page, i);
        if (example.notCaptured.includes(i)) {
          await expect(notCaptured(block)).toHaveCount(1);
          await expect(snapshotImages(block)).toHaveCount(0);
          continue;
        }
        await expect(notCaptured(block)).toHaveCount(0);
        await expect(snapshotImages(block)).toHaveCount(2);
        for (const image of await snapshotImages(block).all()) {
          await expect(image).not.toHaveJSProperty("naturalWidth", 0);
        }
      }
    });
  }
});
