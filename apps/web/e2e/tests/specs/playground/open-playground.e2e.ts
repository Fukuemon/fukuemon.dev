import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

import { PLAYGROUND_TOOLS } from "../../fixtures/playground";
import { codeGroup, codeHeading, rowText } from "../../selectors/playground-list";
import { playgroundNavLink, siteHeaderThemeButton } from "../../selectors/site-header";
import { stubPlayground } from "../../fixtures/stub-playground";
import { presetTheme } from "../../widgets/actions/preset-theme";

const sampleRows = (page: Page) => page.getByTestId(/^playground-list-sample-/);

const box = (locator: Locator) =>
  locator.evaluate((element) => {
    const { top, left, width, height, bottom, right } = element.getBoundingClientRect();
    return { top, left, width, height, bottom, right };
  });

const rowBoxes = async (page: Page, width: number) => {
  await page.setViewportSize({ width, height: 812 });
  await page.goto("/playground");
  const rows = sampleRows(page);
  await expect(rows).toHaveCount(PLAYGROUND_TOOLS.length);
  return rows.evaluateAll((elements) =>
    elements.map((element) => {
      const { top, left, height, right } = element.getBoundingClientRect();
      return { top, left, height, right };
    }),
  );
};

/** トークンを color に当てた要素の計算値。比べる側の色の書き方にそろえる。未定義の変数は親の色を継いで一致しうるので、例外を投げる */
const tokenColor = async (page: Page, token: string) => {
  const { defined, color } = await page.evaluate((name) => {
    const probe = document.body.appendChild(document.createElement("span"));
    probe.style.color = `var(${name})`;
    const style = getComputedStyle(probe);
    const result = { defined: style.getPropertyValue(name).trim(), color: style.color };
    probe.remove();
    return result;
  }, token);
  if (defined === "") throw new Error(`${token} が定義されていない`);
  return color;
};

test.describe("プレイグラウンドの一覧", () => {
  test("ヘッダーの「プレイグラウンド」を押した場合、/playground が開き、「コードを動かす」の見出しと説明文の下に、サンプルが件数を出さずに順に並ぶこと", async ({
    page,
  }) => {
    // トップはヘッダーを庭の描画の後に出すので、庭に依らない記事の一覧から押す
    await page.goto("/articles");
    await playgroundNavLink(page).click();
    await expect(page).toHaveURL(/\/playground\/?$/);
    const heading = page.getByTestId("playground-list-code-title");
    const lead = page.getByTestId("playground-list-lead");
    await expect(heading).toHaveText("コードを動かす");
    await expect(lead).toHaveText("ブラウザの中でコードを書いて動かせます。");
    await expect(codeHeading(page)).toBeVisible();
    // constraint: 件数を見出しの横の別の要素に出しても失敗するように、分類の領域の先頭から 1 件目の名前までの表示文を照合する
    await expect(codeGroup(page)).toHaveText(
      /^\s*コードを動かす\s+ブラウザの中でコードを書いて動かせます。\s+React（Vite）/,
      { useInnerText: true },
    );
    // constraint: 行の全体が 1 つのリンクなので、リンクの文字は名前、説明、画面に出さない「使う技術:」、技術の名前をつないだものになる
    await expect(sampleRows(page)).toHaveText(
      PLAYGROUND_TOOLS.map(
        (tool) => `${tool.name}${tool.description}使う技術:${tool.technologies.join("")}`,
      ),
    );
    const headingBox = await box(heading);
    const leadBox = await box(lead);
    const firstRow = await box(sampleRows(page).first());
    expect(leadBox.top).toBeGreaterThanOrEqual(headingBox.bottom);
    expect(firstRow.top).toBeGreaterThanOrEqual(leadBox.bottom);
  });

  for (const [index, tool] of PLAYGROUND_TOOLS.entries()) {
    test(`${tool.name} のリンクを押した場合、project を付けない URL で、同じタブで開くこと`, async ({
      page,
    }) => {
      await stubPlayground(page);
      await page.goto("/playground");
      const link = sampleRows(page).nth(index);
      await expect(link).not.toHaveAttribute("target");
      await link.click();
      await expect(page).toHaveURL(tool.url);
    });
  }

  for (const { part, press } of [
    {
      part: "名前",
      press: (row: Locator) => rowText(row, "React（Vite）").click(),
    },
    {
      part: "技術の名前",
      press: (row: Locator) => rowText(row, "Vite").click(),
    },
    {
      part: "説明",
      press: (row: Locator) => rowText(row, PLAYGROUND_TOOLS[0].description).click(),
    },
    { part: "余白", press: (row: Locator) => row.click({ position: { x: 2, y: 2 } }) },
  ]) {
    test(`行の${part}を押した場合、その教材のコードの画面が開くこと`, async ({ page }) => {
      await stubPlayground(page);
      await page.goto("/playground");
      await press(sampleRows(page).first());
      await expect(page).toHaveURL(PLAYGROUND_TOOLS[0].url);
    });
  }

  test("ダークを選んで行を押した場合、theme=dark の付いた URL で開くこと", async ({ page }) => {
    await stubPlayground(page);
    await presetTheme(page, "dark");
    await page.goto("/playground");
    await expect(sampleRows(page).first()).toHaveAttribute("href", /[?&]theme=dark$/);
    await sampleRows(page).first().click();
    await expect(page).toHaveURL(`${PLAYGROUND_TOOLS[0].url}&theme=dark`);
  });

  test("幅 320px で開いた場合、行が画面の幅に収まり、幅と高さが 44px 以上になること", async ({
    page,
  }) => {
    const rows = await rowBoxes(page, 320);
    expect(
      rows.map(
        (row) =>
          row.right - row.left >= 44 && row.height >= 44 && row.left >= 0 && row.right <= 320,
      ),
    ).toStrictEqual(PLAYGROUND_TOOLS.map(() => true));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });

  test("幅 899px で開いた場合、サンプルが縦に 1 列に並ぶこと", async ({ page }) => {
    const rows = await rowBoxes(page, 899);
    expect(new Set(rows.map((row) => row.top)).size).toBe(PLAYGROUND_TOOLS.length);
    expect(new Set(rows.map((row) => row.left)).size).toBe(1);
  });

  test("幅 900px で開いた場合、サンプルが 2 列に並び、3 件目が次の行の先頭に来ること", async ({
    page,
  }) => {
    const rows = await rowBoxes(page, 900);
    expect(rows[0]?.top).toBe(rows[1]?.top);
    expect(new Set(rows.map((row) => row.left)).size).toBe(2);
    expect(rows[2]?.top).toBeGreaterThan(rows[0]?.top ?? Number.POSITIVE_INFINITY);
    expect(rows[2]?.left).toBe(rows[0]?.left);
  });

  test("JavaScript が動く場合、JavaScript が必要という案内を出さないこと", async ({ page }) => {
    await page.goto("/playground");
    await expect(page.getByTestId("playground-list-lead")).toBeVisible();
    await expect(page.getByTestId("playground-list-noscript")).toBeHidden();
  });

  test("キーボードだけで操作した場合、Tab でサンプルの行に順に移れて、行の全体に輪が出ること", async ({
    page,
  }) => {
    await page.goto("/playground");
    const links = sampleRows(page);
    // constraint: ヘッダーの最後の要素が明るさのボタンで、その次が一覧のリンクである前提で、ヘッダーから Tab で続くことを見る
    // constraint: 明るさのボタンは、動き出すまでフォーカスを受けない
    await expect(siteHeaderThemeButton(page)).toBeVisible();
    await siteHeaderThemeButton(page).focus();
    for (const index of PLAYGROUND_TOOLS.keys()) {
      await page.keyboard.press("Tab");
      await expect(links.nth(index)).toBeFocused();
      await expect(links.nth(index)).toHaveCSS("outline-style", "solid");
      await expect(links.nth(index)).toHaveCSS("outline-width", "2px");
    }
  });

  test("ハイコントラストで開いた場合、行の区切りの罫と、フォーカスの輪が背景と違う色で出ること", async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: "active", colorScheme: "light" });
    await page.goto("/playground");
    const row = sampleRows(page).first();
    await expect(siteHeaderThemeButton(page)).toBeVisible();
    await siteHeaderThemeButton(page).focus();
    await page.keyboard.press("Tab");
    await expect(row).toBeFocused();
    const colors = await row.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        background: getComputedStyle(document.body).backgroundColor,
        border: style.borderBottomColor,
        borderWidth: style.borderBottomWidth,
        outline: style.outlineColor,
        outlineStyle: style.outlineStyle,
      };
    });
    expect(colors.borderWidth).toBe("1px");
    expect(colors.border).not.toBe(colors.background);
    expect(colors.outlineStyle).toBe("solid");
    expect(colors.outline).not.toBe(colors.background);
  });

  for (const colorScheme of ["light", "dark"] as const) {
    test(`${colorScheme} で開いた場合、名前がリンクの色で出て、axe の違反が 0 件になること`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto("/playground");
      await expect(rowText(sampleRows(page).first(), "React（Vite）")).toHaveCSS(
        "color",
        await tokenColor(page, "--app-color-link"),
      );
      expect((await new AxeBuilder({ page }).analyze()).violations).toStrictEqual([]);
    });
  }
});
