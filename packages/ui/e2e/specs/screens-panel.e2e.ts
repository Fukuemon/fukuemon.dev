import { expect, test, type Locator, type Page } from "@playwright/test";

import dark from "../../src/tokens/app-dark.tokens.json" with { type: "json" };
import light from "../../src/tokens/app.tokens.json" with { type: "json" };
import base from "../../src/tokens/base.tokens.json" with { type: "json" };
import { columns, detail, editor, mark, panel, row } from "../selectors/screens-panel";

const HEADING = "画面見出し";

async function openPanel(page: Page): Promise<void> {
  await page.goto("/?path=/story/画面-記事--list&nav=false&addonPanel=screens-panel/panel");
  await expect(row(page, HEADING)).toBeVisible();
}

// constraint: Tab の回数は行と番号の数で変わるので、目的の項目にフォーカスが来るまで送る
async function tabTo(page: Page, target: Locator): Promise<void> {
  await expect(async () => {
    await page.keyboard.press("Tab");
    await expect(target).toBeFocused({ timeout: 100 });
  }).toPass();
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

async function rectOf(
  locator: Locator,
): Promise<{ left: number; top: number; right: number; bottom: number }> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("表示されていない要素の位置は読めない");
  return { left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height };
}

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

    const outer = await rectOf(panel(page));
    const boxes = [];
    for (const column of columns(page)) {
      if (await column.isVisible()) boxes.push(await rectOf(column));
    }
    expect(boxes).toHaveLength(width < 560 ? 2 : 3);
    for (const [index, box] of boxes.entries()) {
      expect(box.left).toBeGreaterThanOrEqual(outer.left);
      expect(box.right).toBeLessThanOrEqual(outer.right + 0.5);
      for (const other of boxes.slice(index + 1)) {
        const overlapX = Math.min(box.right, other.right) - Math.max(box.left, other.left);
        const overlapY = Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top);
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

test("キーボードだけで操作した場合、行と画像の番号の選択ができること", async ({ page }) => {
  await openPanel(page);
  await panel(page).getByRole("searchbox", { name: "構成要素を絞り込む" }).focus();
  const stop = panel(page).locator('[data-screens-panel-row][tabindex="0"]');
  await tabTo(page, stop);
  await page.keyboard.press("End");
  await expect(row(page, "シリーズへの導線")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(row(page, "薄墨の背景")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expectHeadingDetail(page);

  await tabTo(page, panel(page).locator('[data-screens-panel-mark][tabindex="0"]'));
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(detail(page)).toHaveAttribute("data-screens-panel-element", "記事の一覧");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await expectHeadingDetail(page);
});

test("キーボードだけで操作した場合、状態の切り替えができること", async ({ page }) => {
  await openPanel(page);
  const state = panel(page).getByRole("combobox", { name: "状態" });
  await state.focus();
  // constraint: 閉じた select は、選択肢の先頭の文字で切り替える。矢印キーは macOS では OS の一覧を開き、Playwright の press は日本語の文字を打てない
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchKeyEvent", { type: "keyDown", key: "空", text: "空" });
  await session.send("Input.dispatchKeyEvent", { type: "keyUp", key: "空" });
  await expect(state).toHaveValue("empty");
  // constraint: 空表示の状態は撮影した画像が無い
  await expect(panel(page).locator("[data-screens-panel-no-image]")).toBeVisible();
  await expect(panel(page).getByRole("button", { name: "Story の状態に戻す" })).toBeVisible();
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
  ["primary", "primary-surface"],
  ["on-primary", "primary"],
  ["warn", "surface"],
  ["warn", "warn-surface"],
  ["mark", "on-mark"],
] as const;

function luminance(hex = ""): number {
  expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
  const channel = (start: number): number => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

// constraint: トークンの値を変えても直さずに済むように、期待する色は原典の JSON から読む
function baseColor(reference: string): unknown {
  const name = reference.replace(/^\{base\.color\.|\}$/g, "");
  return Reflect.get(Reflect.get(base.base.color, name) ?? {}, "$value");
}

for (const { scheme, primary } of [
  { scheme: "light", primary: baseColor(light.app.color.primary.$value) },
  { scheme: "dark", primary: baseColor(dark["app-dark"].color.primary.$value) },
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
      const a = luminance(colors[text]);
      const b = luminance(colors[ground]);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      expect(ratio, `${text} / ${ground}`).toBeGreaterThanOrEqual(4.5);
    }
  });
}

test("公開するビルドの場合、詳細を出しても編集の欄が無いこと", async ({ page }) => {
  await openPanel(page);
  await row(page, HEADING).click();
  await expectHeadingDetail(page);
  await expect(editor(page)).toHaveCount(0);
});
