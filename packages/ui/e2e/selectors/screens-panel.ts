import type { FrameLocator, Locator, Page } from "@playwright/test";

// constraint: 仕様パネルはスキルの雛形が描く DOM で、testid を付けない。雛形の data 属性と表示名で指す
export const panel = (page: Page): Locator => page.locator("[data-screens-panel]");

/** manager の下のパネルの、仕様パネルのタブ */
export const panelTab = (page: Page): Locator => page.getByRole("tab", { name: "画面仕様" });

export const row = (page: Page, name: string): Locator =>
  panel(page).locator(`[data-screens-panel-row="${name}"]`);

export const mark = (page: Page, name: string): Locator =>
  panel(page).locator(`[data-screens-panel-mark="${name}"]`);

/** Tab で止まる行と番号 */
export const rowTabStop = (page: Page): Locator =>
  panel(page).locator('[data-screens-panel-row][tabindex="0"]');

export const markTabStop = (page: Page): Locator =>
  panel(page).locator('[data-screens-panel-mark][tabindex="0"]');

export const detail = (page: Page): Locator => panel(page).locator("[data-screens-panel-element]");

export const detailHeading = (page: Page, name: string): Locator =>
  detail(page).getByRole("heading", { level: 3, name });

export const editor = (page: Page): Locator => panel(page).locator("[data-screens-panel-editor]");

export const search = (page: Page): Locator =>
  panel(page).getByRole("searchbox", { name: "構成要素を絞り込む" });

export const stateSelect = (page: Page): Locator =>
  panel(page).getByRole("combobox", { name: "状態" });

export const button = (page: Page, name: string): Locator =>
  panel(page).getByRole("button", { name });

export const shotImage = (page: Page): Locator =>
  panel(page).locator("[data-screens-panel-shot] img");

export const noImage = (page: Page): Locator =>
  panel(page).locator("[data-screens-panel-no-image]");

/** 一覧、画像、詳細の 3 つの列 */
export const columns = (page: Page): { side: Locator; shot: Locator; detailColumn: Locator } => ({
  side: panel(page).locator(".sp-side"),
  shot: panel(page).locator(".sp-shot"),
  detailColumn: panel(page).locator(".sp-detail-column"),
});

/** 横にはみ出してはいけない帯と列 */
export const scrollAreas = (page: Page): Locator =>
  panel(page).locator(".sp-bar, .sp-filter, .sp-scroll, .sp-step");

export const preview = (page: Page): FrameLocator => page.frameLocator("#storybook-preview-iframe");

/** 「Story から選ぶ」の間、Story の全面を覆う層 */
export const selectionLayer = (page: Page): Locator =>
  preview(page).locator("#screens-panel-layer");

export const storyElement = (page: Page, testid: string): Locator =>
  preview(page).getByTestId(testid);
