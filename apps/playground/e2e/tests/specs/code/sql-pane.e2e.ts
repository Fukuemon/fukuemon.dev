import AxeBuilder from "@axe-core/playwright";
import { expect, type FrameLocator, type Locator, type Page, test } from "@playwright/test";

import { fakeRuntimeBackend } from "../../fixtures/code-page";
import { openNodeDatabasePage, openProjectFrame } from "../../fixtures/connected";
import { expectLineInView, openKeyboard } from "../../fixtures/keyboard";
import { DATABASE_READY_TIMEOUT_MS } from "../../fixtures/timeouts";
import {
  anyTab,
  editorContent,
  editorHelpButton,
  helpPanel,
  namedTabList,
  paneTab,
  panelTab,
  saveButton,
  sqlActiveLine,
  sqlContent,
  sqlHelpButton,
  sqlInputBody,
  sqlLines,
  sqlRegion,
  sqlResult,
  sqlResultTable,
  sqlRunButton,
  sqlRunRow,
  sqlScroller,
  sqlTextbox,
} from "../../selectors/code-page";
import { openCode } from "./steps";

type Scope = Page | FrameLocator;

const boxOf = async (target: Locator) => {
  const box = await target.boundingBox();
  if (!box) throw new Error("要素が出ていない");
  return box;
};

/** DB を使う Node の教材を単独の画面で開き、SQL のペインを出す */
async function openStandalone(page: Page) {
  await fakeRuntimeBackend(page);
  await openNodeDatabasePage(page);
  await expect(editorContent(page)).toBeVisible();
  const wide =
    (page.viewportSize()?.width ?? 0) >= 768 && (page.viewportSize()?.height ?? 0) >= 500;
  await (wide ? panelTab(page, "SQL") : paneTab(page, "SQL")).click();
  await expect(sqlContent(page)).toBeVisible({ timeout: DATABASE_READY_TIMEOUT_MS });
}

/** DB を使う Node の教材を記事の枠で開き、SQL のペインを出す。connect が undefined のときは接続しない */
async function openFrame(
  page: Page,
  baseURL: string,
  connect: { controlsPanes: boolean } | undefined,
) {
  await fakeRuntimeBackend(page);
  const article = await openProjectFrame(page, baseURL, "node-db");
  const { frame, send } = article;
  await expect(editorContent(frame)).toBeVisible();
  if (connect) {
    await send({ type: "connect", version: 1, ...connect });
    await expect
      .poll(async () => (await article.received()).map((message) => message.type))
      .toContain("ready");
  }
  if (connect?.controlsPanes) {
    await send({ type: "show-pane", version: 1, pane: "sql", focus: false });
  } else {
    const narrow = (page.viewportSize()?.width ?? 0) < 768;
    await (narrow && !connect ? paneTab(frame, "SQL") : panelTab(frame, "SQL")).click();
  }
  await expect(sqlContent(frame)).toBeVisible({ timeout: DATABASE_READY_TIMEOUT_MS });
  return article;
}

/** 「?」が行の右端にあり、「SQL を実行」と重ならない */
async function expectHelpAtRowEnd(scope: Scope) {
  await expect(async () => {
    const row = await boxOf(sqlRunRow(scope));
    const help = await boxOf(sqlHelpButton(scope));
    const run = await boxOf(sqlRunButton(scope));
    expect(help.x + help.width).toBeCloseTo(row.x + row.width, 0);
    expect(help.x).toBeGreaterThanOrEqual(run.x + run.width);
  }).toPass();
}

/** 「query.sql」の段が無く、入力欄が height の高さで、「?」が行の右端にある */
async function expectBandless(scope: Scope, height: number) {
  await expect(anyTab(scope, "query.sql")).toHaveCount(0);
  await expect(namedTabList(sqlRegion(scope), "開いたファイル")).toHaveCount(0);
  await expect(async () => {
    expect((await boxOf(sqlInputBody(scope))).height).toBeCloseTo(height, 0);
  }).toPass();
  await expectHelpAtRowEnd(scope);
}

/** 押して開いた説明が、ボタンの上に出て、全文が切れずに見える */
async function expectHelpOpensAbove(scope: Scope) {
  const button = sqlHelpButton(scope);
  await button.click();
  const panel = await helpPanel(scope, button);
  await expect(panel).toBeVisible();
  await expect(async () => {
    const panelBox = await boxOf(panel);
    expect(panelBox.y + panelBox.height).toBeLessThanOrEqual((await boxOf(button)).y);
    // constraint: 親の overflow で切れた部分と、ほかの要素が重なった部分は、座標の先の要素が説明にならない
    const hidden = await panel.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const points = [rect.left + 3, rect.right - 3].flatMap((x) =>
        [rect.top + 3, rect.top + rect.height / 2, rect.bottom - 3].map((y) => [x, y] as const),
      );
      return points.filter(([x, y]) => !element.contains(document.elementFromPoint(x, y))).length;
    });
    expect(hidden).toBe(0);
    expect(await panel.evaluate((element) => element.scrollHeight <= element.clientHeight)).toBe(
      true,
    );
  }).toPass();
  await button.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(button).toBeFocused();
}

for (const [name, width, height, touch, inputHeight] of [
  ["PC の単独の画面", 1280, 800, false, 127],
  ["幅 390px のスマホ", 390, 664, true, 115],
  ["幅 320px のスマホ", 320, 568, true, 115],
] as const) {
  test.describe(name, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    test("段が無く、「?」が行の右端にあり、説明が上に開くこと", async ({ page }) => {
      await openStandalone(page);
      await expectBandless(page, inputHeight);
      await expectHelpOpensAbove(page);
    });
  });
}

for (const [name, width, height, connect] of [
  ["記事と接続した、タブで切り替える枠", 390, 700, { controlsPanes: true }],
  ["記事と接続した、上下に並べる枠", 700, 800, { controlsPanes: false }],
  ["記事と接続できない、幅 768px 以上の枠", 900, 700, undefined],
  ["記事と接続できない、幅 768px 未満の枠", 390, 700, undefined],
] as const) {
  test.describe(name, () => {
    test.use({ viewport: { width, height } });

    test("段が無く、「?」が行の右端にあり、説明が上に開くこと", async ({ page, baseURL }) => {
      const { frame } = await openFrame(page, baseURL ?? "", connect);
      await expectBandless(frame, 127);
      await expectHelpOpensAbove(frame);
    });
  });
}

test.describe("触る端末の高さ 500px 未満の画面", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test("入力していないときは 83px で 3 行が見え、入力中は 128px で「?」とカーソルの行が出ること", async ({
    page,
  }) => {
    await openStandalone(page);
    await sqlContent(page).fill("select 1,\n2,\n3;");
    await sqlContent(page).blur();
    await expectBandless(page, 83);
    await expect(sqlLines(page)).toHaveCount(3);
    for (const line of await sqlLines(page).all()) {
      await expectLineInView(line, sqlScroller(page), { top: 0, bottom: 390 });
    }
    await expectHelpOpensAbove(page);

    await sqlContent(page).click();
    await openKeyboard(page, 170);
    await expect(async () => {
      expect((await boxOf(sqlInputBody(page))).height).toBeCloseTo(128, 0);
    }).toPass();
    await expect(sqlHelpButton(page)).toBeInViewport({ ratio: 1 });
    await expectLineInView(sqlActiveLine(page), sqlScroller(page), { top: 0, bottom: 220 });
    await expectHelpOpensAbove(page);
  });
});

test("Esc の後の Tab は、「SQL を実行」、「?」の順に移ること", async ({ page }) => {
  await openStandalone(page);
  await sqlContent(page).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  await expect(sqlRunButton(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(sqlHelpButton(page)).toBeFocused();
});

test("入力欄の名前は「SQL」で、キーの操作の説明を持ち、「query.sql」を読み上げないこと", async ({
  page,
}) => {
  await openStandalone(page);
  await expect(sqlTextbox(page)).toHaveAccessibleDescription(/Esc の後の Tab/);
  expect(await sqlRegion(page).ariaSnapshot()).not.toContain("query.sql");
  await expect(anyTab(page, "query.sql")).toHaveCount(0);
});

test("開いた説明は、外を押すと閉じること", async ({ page }) => {
  await openStandalone(page);
  const button = sqlHelpButton(page);
  await button.click();
  const panel = await helpPanel(page, button);
  await expect(panel).toBeVisible();
  await sqlResult(page).click();
  await expect(panel).toHaveCount(0);
});

test("結果が無いとき、実行中、結果があるときで、実行の行の高さと「?」の位置が変わらないこと", async ({
  page,
}) => {
  await openStandalone(page);
  const place = async () => ({
    row: await boxOf(sqlRunRow(page)),
    help: await boxOf(sqlHelpButton(page)),
  });
  const before = await place();
  await sqlContent(page).fill("select pg_sleep(2), 766 as answer");
  await sqlRunButton(page).click();
  await expect(sqlRunButton(page)).toHaveAttribute("aria-busy", "true");
  expect(await place()).toStrictEqual(before);
  await expect(sqlResultTable(page)).toBeVisible({ timeout: DATABASE_READY_TIMEOUT_MS });
  expect(await place()).toStrictEqual(before);
});

test("SQL のペインは、説明を閉じた状態と開いた状態で、axe の違反が無いこと", async ({ page }) => {
  await openStandalone(page);
  const violations = async () =>
    (await new AxeBuilder({ page }).analyze()).violations.map((violation) => violation.id);
  expect(await violations()).toStrictEqual([]);
  await sqlHelpButton(page).click();
  expect(await violations()).toStrictEqual([]);
});

test.describe("触る端末の「?」", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  test("押せる範囲が 44×44px であること", async ({ page }) => {
    await openStandalone(page);
    const missed = await sqlHelpButton(page).evaluate((button) => {
      const rect = button.getBoundingClientRect();
      const [x, y] = [rect.left + rect.width / 2, rect.top + rect.height / 2];
      return [-21.5, 21.5]
        .flatMap((dx) => [-21.5, 21.5].map((dy) => [x + dx, y + dy] as const))
        .filter(([px, py]) => !button.contains(document.elementFromPoint(px, py))).length;
    });
    expect(missed).toBe(0);
  });
});

/** 押して開いた説明が、ボタンの下に出る */
async function expectOpensBelow(page: Page, button: Locator) {
  await button.click();
  const panel = await helpPanel(page, button);
  await expect(panel).toBeVisible();
  const box = await boxOf(button);
  expect((await boxOf(panel)).y).toBeGreaterThanOrEqual(box.y + box.height);
}

test("エディタの「?」は、今と同じく下に開くこと", async ({ page }) => {
  await openStandalone(page);
  await expectOpensBelow(page, editorHelpButton(page));
});

test("SQL だけの教材は、「query.sql」の段に「保存」と「?」があり、説明が下に開くこと", async ({
  page,
}) => {
  await openCode(page, "?runtimes=sql");
  await expect(sqlContent(page)).toBeVisible({ timeout: DATABASE_READY_TIMEOUT_MS });
  await expect(anyTab(page, "query.sql")).toBeVisible();
  const tab = await boxOf(anyTab(page, "query.sql"));
  for (const control of [saveButton(page), sqlHelpButton(page)]) {
    const box = await boxOf(control);
    expect(box.y + box.height / 2).toBeCloseTo(tab.y + tab.height / 2, -1);
  }
  await expectOpensBelow(page, sqlHelpButton(page));
});
