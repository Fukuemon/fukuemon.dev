import { expect, test } from "@playwright/test";

import { PLAYGROUND_TOOLS } from "../../fixtures/playground";
import { rowText } from "../../selectors/playground-list";

// constraint: test.use の javaScriptEnabled: false は HTML の読み方を変えず noscript の中身が要素にならないので、ブラウザの設定で止める
test.use({ launchOptions: { args: ["--blink-settings=scriptEnabled=false"] } });

test.describe("JavaScript が動かないプレイグラウンドの一覧", () => {
  test("開いた場合、5 件の名前、説明、技術の名前と、JavaScript が必要という案内を出すこと", async ({
    page,
  }) => {
    await page.goto("/playground");
    await expect(page.getByTestId("playground-list-lead")).toBeVisible();
    const rows = page.getByTestId(/^playground-list-sample-/);
    await expect(rows).toHaveCount(PLAYGROUND_TOOLS.length);
    for (const [index, tool] of PLAYGROUND_TOOLS.entries()) {
      const texts = [tool.name, tool.description, ...tool.technologies];
      for (const text of texts) {
        // constraint: 名前と技術の名前が同じ行（Hono）があるので、見える要素の数で照合する
        await expect(rowText(rows.nth(index), text).filter({ visible: true })).toHaveCount(
          texts.filter((other) => other === text).length,
        );
      }
    }
    const notice = page.getByTestId("playground-list-noscript");
    await expect(notice).toBeVisible();
    await expect(notice).toHaveText("コードを書き換えて動かすには、JavaScript が必要です。");
  });
});
