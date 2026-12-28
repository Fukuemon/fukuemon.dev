import { expect, test } from "@playwright/test";

import { PLAYGROUND_TOOLS } from "../../fixtures/playground";
import { playgroundNavLink, siteHeaderThemeButton } from "../../selectors/site-header";
import { stubPlayground } from "../../fixtures/stub-playground";

test.describe("プレイグラウンドの一覧", () => {
  test("ヘッダーの「プレイグラウンド」を押した場合、/playground が開き、サンプルが説明と技術の名前と一緒に順に並ぶこと", async ({
    page,
  }) => {
    // トップはヘッダーを庭の描画の後に出すので、庭に依らない記事の一覧から押す
    await page.goto("/articles");
    await playgroundNavLink(page).click();
    await expect(page).toHaveURL(/\/playground\/?$/);
    await expect(page.getByTestId("playground-list-lead")).toHaveText(
      "ブラウザの中でコードを書いて動かせます。",
    );
    // カードの全体が 1 つのリンクなので、リンクの文字は題、説明、画面に出さない「使う技術:」、技術の名前をつないだものになる
    await expect(page.getByTestId(/^playground-list-sample-/)).toHaveText(
      PLAYGROUND_TOOLS.map(
        (tool) => `${tool.name}${tool.description}使う技術:${tool.technologies.join("")}`,
      ),
    );
  });

  for (const [index, tool] of PLAYGROUND_TOOLS.entries()) {
    test(`${tool.name} のリンクを押した場合、project を付けない URL で、同じタブで開くこと`, async ({
      page,
    }) => {
      await stubPlayground(page);
      await page.goto("/playground");
      const link = page.getByTestId(/^playground-list-sample-/).nth(index);
      await expect(link).not.toHaveAttribute("target");
      await link.click();
      await expect(page).toHaveURL(tool.url);
    });
  }

  test("幅 320px で開いた場合、サンプルのリンクが画面の幅に収まり、44px 四方以上を押せること", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 812 });
    await page.goto("/playground");
    const links = page.getByTestId(/^playground-list-sample-/);
    await expect(links).toHaveCount(PLAYGROUND_TOOLS.length);
    const fits = await links.evaluateAll((elements) =>
      elements.map((element) => {
        const box = element.getBoundingClientRect();
        return {
          large: box.width >= 44 && box.height >= 44,
          inside: box.left >= 0 && box.right <= window.innerWidth,
        };
      }),
    );
    expect(fits).toStrictEqual(PLAYGROUND_TOOLS.map(() => ({ large: true, inside: true })));
    const width = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      inner: window.innerWidth,
    }));
    expect(width).toStrictEqual({ scroll: 320, inner: 320 });
  });

  test("JavaScript が動く場合、JavaScript が必要という案内を出さないこと", async ({ page }) => {
    await page.goto("/playground");
    await expect(page.getByTestId("playground-list-lead")).toBeVisible();
    await expect(page.getByTestId("playground-list-noscript")).toBeHidden();
  });

  test("キーボードだけで操作した場合、Tab でサンプルのリンクに順に移れること", async ({ page }) => {
    await page.goto("/playground");
    const links = page.getByTestId(/^playground-list-sample-/);
    // constraint: ヘッダーの最後の要素が明るさのボタンで、その次が一覧のリンクである前提で、ヘッダーから Tab で続くことを見る
    // constraint: 明るさのボタンは、動き出すまでフォーカスを受けない
    await expect(siteHeaderThemeButton(page)).toBeVisible();
    await siteHeaderThemeButton(page).focus();
    for (const index of PLAYGROUND_TOOLS.keys()) {
      await page.keyboard.press("Tab");
      await expect(links.nth(index)).toBeFocused();
    }
  });
});
