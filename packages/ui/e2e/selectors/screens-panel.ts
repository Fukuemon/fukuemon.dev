import type { Locator, Page } from "@playwright/test";

// constraint: 仕様パネルはスキルの雛形が描く DOM で、testid を付けない。雛形の data 属性と表示名で指す
export const panel = (page: Page): Locator => page.locator("[data-screens-panel]");

export const row = (page: Page, name: string): Locator =>
  panel(page).locator(`[data-screens-panel-row="${name}"]`);

export const mark = (page: Page, name: string): Locator =>
  panel(page).locator(`[data-screens-panel-mark="${name}"]`);

export const detail = (page: Page): Locator => panel(page).locator("[data-screens-panel-element]");

export const editor = (page: Page): Locator => panel(page).locator("[data-screens-panel-editor]");

/** 一覧、画像、詳細の 3 つの列 */
export const columns = (page: Page): Locator[] =>
  [".sp-side", ".sp-shot", ".sp-detail-column"].map((name) => panel(page).locator(name));
