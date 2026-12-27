import { expect, test, type Page } from "@playwright/test";

import { columns, detail, editor, mark, panel, row } from "../selectors/screens-panel";

const HEADING = "画面見出し";

async function openPanel(page: Page): Promise<void> {
  await page.goto("/?path=/story/画面-記事--list&nav=false&addonPanel=screens-panel/panel");
  await expect(row(page, HEADING)).toBeVisible();
}

async function expectHeadingDetail(page: Page): Promise<void> {
  await expect(detail(page)).toHaveAttribute("data-screens-panel-element", HEADING);
  await expect(detail(page)).toContainText("article-list-heading");
}

test("一覧の行、画像の番号、Story の要素を選んだ場合、同じ構成要素の詳細が出ること", async ({
  page,
}) => {
  await openPanel(page);
  await row(page, HEADING).click();
  await expectHeadingDetail(page);

  await row(page, "記事の一覧").click();
  await mark(page, HEADING).click();
  await expectHeadingDetail(page);

  await row(page, "記事の一覧").click();
  await panel(page).getByRole("button", { name: "Story から選ぶ" }).click();
  const preview = page.frameLocator("#storybook-preview-iframe");
  // constraint: 選択の層が載るまでは Story がクリックを受けるので、詳細が変わるまで押し直す
  await expect(async () => {
    await preview.getByTestId("article-list-heading").click({ force: true });
    await expectHeadingDetail(page);
  }).toPass();
});

// constraint: パネルの幅は manager の配置で決まるので、パネルの要素の幅を直に変えて、3 段階の並べ方を出す
for (const { width, layout } of [
  { width: 1000, layout: "3 列" },
  { width: 700, layout: "一覧と、画像と詳細の 2 列" },
  { width: 480, layout: "画像の下に一覧か詳細" },
]) {
  test(`パネルの幅が ${width}px の場合、${layout}が重ならずはみ出さないこと`, async ({ page }) => {
    await openPanel(page);
    await panel(page).evaluate((node, value) => {
      node.style.width = `${String(value)}px`;
    }, width);
    await row(page, HEADING).click();
    await expectHeadingDetail(page);

    const outer = await panel(page).boundingBox();
    const boxes = [];
    for (const column of columns(page)) {
      if (await column.isVisible()) boxes.push(await column.boundingBox());
    }
    expect(boxes).toHaveLength(width < 560 ? 2 : 3);
    for (const [index, box] of boxes.entries()) {
      expect(box!.x).toBeGreaterThanOrEqual(outer!.x);
      expect(box!.x + box!.width).toBeLessThanOrEqual(outer!.x + outer!.width + 0.5);
      for (const other of boxes.slice(index + 1)) {
        const overlapX =
          Math.min(box!.x + box!.width, other!.x + other!.width) - Math.max(box!.x, other!.x);
        const overlapY =
          Math.min(box!.y + box!.height, other!.y + other!.height) - Math.max(box!.y, other!.y);
        expect(Math.min(overlapX, overlapY)).toBeLessThanOrEqual(0.5);
      }
    }
    const overflowing = await panel(page).evaluate((node) =>
      [...node.querySelectorAll(".sp-bar, .sp-filter, .sp-scroll, .sp-step")]
        .filter((item) => item.clientWidth > 0 && item.scrollWidth > item.clientWidth)
        .map((item) => item.className),
    );
    expect(overflowing).toEqual([]);

    if (width < 560) {
      await panel(page).getByRole("button", { name: "一覧に戻る" }).click();
      await expect(row(page, HEADING)).toBeFocused();
    }
  });
}

test("キーボードだけで操作した場合、行の選択ができること", async ({ page }) => {
  await openPanel(page);
  await panel(page).getByRole("searchbox", { name: "構成要素を絞り込む" }).focus();
  const stop = panel(page).locator('[data-screens-panel-row][tabindex="0"]');
  await expect(async () => {
    await page.keyboard.press("Tab");
    await expect(stop).toBeFocused({ timeout: 100 });
  }).toPass();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expectHeadingDetail(page);
});

test("キーボードだけで操作した場合、状態の切り替えができること", async ({ page }) => {
  // constraint: macOS の Chromium は、閉じた select をキーで切り替えず、Playwright が操作できない OS の一覧を開く
  test.skip(process.platform === "darwin", "macOS では select の一覧を操作できない");
  await openPanel(page);
  const state = panel(page).getByRole("combobox", { name: "状態" });
  await state.focus();
  await page.keyboard.press("ArrowDown");
  await expect(state).toHaveValue("empty");
});

// constraint: Storybook の theme は OS の明暗に従う。色の組は spec-panel.md の「パネルの色を合わせる」と、CSS が重ねて使う組
const PAIRS = [
  ["text", "surface"],
  ["text", "subtle"],
  ["text", "primary-surface"],
  ["text", "warn-surface"],
  ["muted", "surface"],
  ["muted", "subtle"],
  ["muted", "ground"],
  ["primary", "surface"],
  ["on-primary", "primary"],
  ["warn", "surface"],
  ["warn", "warn-surface"],
  ["mark", "on-mark"],
] as const;

function luminance(hex: string): number {
  expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
  const [r, g, b] = [1, 3, 5].map((start) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

for (const { scheme, primary } of [
  { scheme: "light", primary: "#2b5a44" },
  { scheme: "dark", primary: "#9ad3b6" },
] as const) {
  test(`OS の設定が ${scheme} の場合、トークンの色で、文字と地のコントラスト比が 4.5 以上であること`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openPanel(page);
    const names = [...new Set(PAIRS.flat())];
    const colors = await panel(page).evaluate(
      (node, keys) =>
        Object.fromEntries(
          keys.map((key) => [key, getComputedStyle(node).getPropertyValue(`--sp-${key}`).trim()]),
        ),
      names,
    );
    expect(colors["primary"]).toBe(primary);
    for (const [text, ground] of PAIRS) {
      const [low, high] = [luminance(colors[text]!), luminance(colors[ground]!)].sort(
        (a, b) => a - b,
      );
      expect((high! + 0.05) / (low! + 0.05), `${text} / ${ground}`).toBeGreaterThanOrEqual(4.5);
    }
  });
}

test("公開するビルドの場合、詳細を出しても編集の欄が無いこと", async ({ page }) => {
  await openPanel(page);
  await row(page, HEADING).click();
  await expectHeadingDetail(page);
  await expect(editor(page)).toHaveCount(0);
});
