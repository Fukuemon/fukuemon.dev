import { expect, test, type Locator, type Page } from "@playwright/test";

import dark from "../../src/tokens/app-dark.tokens.json" with { type: "json" };
import light from "../../src/tokens/app.tokens.json" with { type: "json" };
import base from "../../src/tokens/base.tokens.json" with { type: "json" };
import {
  button,
  columns,
  detail,
  detailHeading,
  editor,
  mark,
  markTabStop,
  noImage,
  panel,
  panelTab,
  row,
  rowTabStop,
  scrollAreas,
  search,
  selectionLayer,
  shotImage,
  stateSelect,
  storyElement,
} from "../selectors/screens-panel";

const HEADING = "画面見出し";
const LIST = "記事の一覧";

async function openPanel(page: Page): Promise<void> {
  await page.goto("/?path=/story/画面-記事--list&nav=false&addonPanel=screens-panel/panel");
  await expect(row(page, HEADING)).toBeVisible();
}

// constraint: 上限より多く Tab を送ると、順序が誤っていても一周して目的の項目に着く
async function tabTo(page: Page, target: Locator, limit: number): Promise<void> {
  for (let count = 0; count < limit; count += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((node) => node === document.activeElement)) return;
  }
  await expect(target).toBeFocused();
}

async function expectHeadingDetail(page: Page): Promise<void> {
  await expect(detail(page)).toHaveAttribute("data-screens-panel-element", HEADING);
  await expect(detailHeading(page, HEADING)).toBeVisible();
  await expect(detail(page)).toContainText("article-list-heading");
}

async function expectListDetail(page: Page): Promise<void> {
  await expect(detail(page)).toHaveAttribute("data-screens-panel-element", LIST);
  await expect(detailHeading(page, LIST)).toBeVisible();
  await expect(detail(page)).toContainText("article-list-results");
  await expect(detail(page)).toContainText("公開済みの記事が 1 本以上あるとき、表示する。");
}

async function selectHeading(page: Page): Promise<void> {
  await row(page, HEADING).click();
  await expectHeadingDetail(page);
}

async function rectOf(
  locator: Locator,
): Promise<{ left: number; top: number; right: number; bottom: number }> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("表示されていない要素の位置は読めない");
  return { left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height };
}

test("一覧の行、画像の番号、Story の要素を選んだ場合、同じ構成要素の詳細が出ること", async ({
  page,
}) => {
  // constraint: 既定の高さでは、Story の一覧の中央が manager のパネルの境界に重なり、押せない
  await page.setViewportSize({ width: 1280, height: 1000 });
  await openPanel(page);
  await expect
    .poll(() =>
      shotImage(page).evaluate(
        (node) => node instanceof HTMLImageElement && node.complete && node.naturalWidth > 0,
      ),
    )
    .toBe(true);

  await selectHeading(page);
  await row(page, LIST).click();
  await expectListDetail(page);

  await selectHeading(page);
  await mark(page, LIST).click();
  await expectListDetail(page);

  await selectHeading(page);
  await button(page, "Story から選ぶ").click();
  await expect(selectionLayer(page)).toBeVisible();
  const target = await rectOf(storyElement(page, "article-list-results"));
  const layer = await rectOf(selectionLayer(page));
  await selectionLayer(page).click({
    position: {
      x: (target.left + target.right) / 2 - layer.left,
      y: (target.top + target.bottom) / 2 - layer.top,
    },
  });
  await expectListDetail(page);
});

async function expectColumns(page: Page, width: number, visible: Locator[]): Promise<void> {
  const outer = await rectOf(panel(page));
  expect(outer.right - outer.left).toBeCloseTo(width, 0);
  const boxes = [];
  for (const column of visible) boxes.push(await rectOf(column));
  for (const [index, box] of boxes.entries()) {
    expect(box.left).toBeGreaterThanOrEqual(outer.left - 0.5);
    expect(box.right).toBeLessThanOrEqual(outer.right + 0.5);
    expect(box.top).toBeGreaterThanOrEqual(outer.top - 0.5);
    expect(box.bottom).toBeLessThanOrEqual(outer.bottom + 0.5);
    for (const other of boxes.slice(index + 1)) {
      const overlapX = Math.min(box.right, other.right) - Math.max(box.left, other.left);
      const overlapY = Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top);
      expect(Math.min(overlapX, overlapY)).toBeLessThanOrEqual(0.5);
    }
  }
  const overflowing = await scrollAreas(page).evaluateAll((nodes: Element[]): string[] =>
    nodes
      .filter((item) => item.clientWidth > 0 && item.scrollWidth > item.clientWidth)
      .map((item) => item.className),
  );
  expect(overflowing).toEqual([]);
}

// constraint: パネルの幅は manager の配置で決まるので、パネルの要素の幅を直に変えて、3 段階の並べ方を出す
async function setPanelWidth(page: Page, width: number): Promise<void> {
  await panel(page).evaluate((node, value) => {
    node.style.width = `${String(value)}px`;
  }, width);
}

for (const width of [1000, 880]) {
  test(`パネルの幅が ${width}px の場合、上端がそろった 3 列が左から順に並ぶこと`, async ({
    page,
  }) => {
    await openPanel(page);
    await setPanelWidth(page, width);
    await selectHeading(page);
    const { side, shot, detailColumn } = columns(page);
    await expectColumns(page, width, [side, shot, detailColumn]);
    const [a, b, c] = [await rectOf(side), await rectOf(shot), await rectOf(detailColumn)];
    expect(b.top).toBeCloseTo(a.top, 0);
    expect(c.top).toBeCloseTo(a.top, 0);
    expect(b.left).toBeGreaterThanOrEqual(a.right - 0.5);
    expect(c.left).toBeGreaterThanOrEqual(b.right - 0.5);
  });
}

for (const width of [879, 700, 560]) {
  test(`パネルの幅が ${width}px の場合、一覧の右で、画像の下に詳細が並ぶこと`, async ({ page }) => {
    await openPanel(page);
    await setPanelWidth(page, width);
    await selectHeading(page);
    const { side, shot, detailColumn } = columns(page);
    await expectColumns(page, width, [side, shot, detailColumn]);
    const [a, b, c] = [await rectOf(side), await rectOf(shot), await rectOf(detailColumn)];
    expect(b.left).toBeGreaterThanOrEqual(a.right - 0.5);
    expect(c.top).toBeGreaterThanOrEqual(b.bottom - 0.5);
    expect(c.left).toBeCloseTo(b.left, 0);
  });
}

for (const width of [559, 480]) {
  test(`パネルの幅が ${width}px の場合、画像の下に一覧か詳細が出ること`, async ({ page }) => {
    await openPanel(page);
    await setPanelWidth(page, width);
    const { side, shot, detailColumn } = columns(page);

    await expect(detailColumn).toBeHidden();
    await expectColumns(page, width, [shot, side]);
    expect((await rectOf(side)).top).toBeGreaterThanOrEqual((await rectOf(shot)).bottom - 0.5);

    await selectHeading(page);
    await expect(side).toBeHidden();
    await expectColumns(page, width, [shot, detailColumn]);
    expect((await rectOf(detailColumn)).top).toBeGreaterThanOrEqual(
      (await rectOf(shot)).bottom - 0.5,
    );

    await button(page, "一覧に戻る").click();
    await expect(row(page, HEADING)).toBeFocused();
  });
}

test("キーボードだけで操作した場合、行と画像の番号の選択ができること", async ({ page }) => {
  await openPanel(page);
  await search(page).focus();
  await tabTo(page, rowTabStop(page), 6);
  await page.keyboard.press("End");
  await expect(row(page, "シリーズへの導線")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(row(page, "薄墨の背景")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expectHeadingDetail(page);

  await tabTo(page, markTabStop(page), 4);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(detail(page)).toHaveAttribute("data-screens-panel-element", LIST);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await expectHeadingDetail(page);
});

test("キーボードだけで操作した場合、状態の切り替えができること", async ({ page }) => {
  await openPanel(page);
  const state = stateSelect(page);
  await panelTab(page).focus();
  await tabTo(page, state, 10);
  await expect(state).toHaveValue("initial");
  // constraint: 閉じた select は、選択肢の先頭の文字で切り替える。矢印キーは macOS では OS の一覧を開き、Playwright の press は日本語の文字を打てない
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("Input.dispatchKeyEvent", { type: "keyDown", key: "空", text: "空" });
    await session.send("Input.dispatchKeyEvent", { type: "keyUp", key: "空" });
  } finally {
    await session.detach();
  }
  await expect(state).toHaveValue("empty");
  // constraint: 空表示の状態は撮影した画像が無い
  await expect(noImage(page)).toBeVisible();
  await expect(button(page, "Story の状態に戻す")).toBeVisible();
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
  ["muted", "primary-surface"],
  ["muted", "warn-surface"],
  ["primary", "surface"],
  ["primary", "primary-surface"],
  ["on-primary", "primary"],
  ["warn", "surface"],
  ["warn", "subtle"],
  ["warn", "primary-surface"],
  ["warn", "warn-surface"],
  ["mark", "on-mark"],
] as const;

/** トークンの 16 進の色か、計算後の `rgb()` の色の相対輝度 */
function luminance(color = ""): number {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color);
  const channels = hex
    ? hex.slice(1).map((value) => Number.parseInt(value, 16))
    : (rgb?.slice(1).map(Number) ?? []);
  expect(channels, `色として読めない: ${color}`).toHaveLength(3);
  const [red = 0, green = 0, blue = 0] = channels.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(text: string | undefined, ground: string | undefined): number {
  const a = luminance(text);
  const b = luminance(ground);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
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
      expect(contrast(colors[text], colors[ground]), `${text} / ${ground}`).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });

  test(`OS の設定が ${scheme} の場合、絞り込みの案内文と欄の地のコントラスト比が 4.5 以上であること`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openPanel(page);
    const colors = await search(page).evaluate((node) => ({
      text: getComputedStyle(node, "::placeholder").color,
      ground: getComputedStyle(node).backgroundColor,
    }));
    expect(contrast(colors.text, colors.ground)).toBeGreaterThanOrEqual(4.5);
  });
}

test("公開するビルドの場合、詳細を出しても編集の欄が無いこと", async ({ page }) => {
  await openPanel(page);
  await selectHeading(page);
  await expect(editor(page)).toHaveCount(0);
});
