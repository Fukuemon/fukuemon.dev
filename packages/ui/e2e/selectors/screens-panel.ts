import type { FrameLocator, Locator, Page } from "@playwright/test";

// constraint: 仕様パネルはスキルの雛形が描く DOM で、testid を付けない。雛形の data 属性と表示名で指す
/** 仕様パネルの全体。 */
export const panel = (page: Page): Locator => page.locator("[data-screens-panel]");

/** manager の下のパネルの、仕様パネルのタブ */
export const panelTab = (page: Page): Locator => page.getByRole("tab", { name: "画面仕様" });

/** 構成要素の一覧の、name の行。 */
export const row = (page: Page, name: string): Locator =>
  panel(page).locator(`[data-screens-panel-row="${name}"]`);

/** 画像に重ねた、name の番号の印。 */
export const mark = (page: Page, name: string): Locator =>
  panel(page).locator(`[data-screens-panel-mark="${name}"]`);

/** Tab で止まる行と番号 */
export const rowTabStop = (page: Page): Locator =>
  panel(page).locator('[data-screens-panel-row][tabindex="0"]');

/** 番号の印のうち、Tab のキーで止まる印。 */
export const markTabStop = (page: Page): Locator =>
  panel(page).locator('[data-screens-panel-mark][tabindex="0"]');

/** 選んだ構成要素の詳細の欄。 */
export const detail = (page: Page): Locator => panel(page).locator("[data-screens-panel-element]");

/** 詳細の欄の、name の見出し。 */
export const detailHeading = (page: Page, name: string): Locator =>
  detail(page).getByRole("heading", { level: 3, name });

/** 仕様の文を書き換える欄。 */
export const editor = (page: Page): Locator => panel(page).locator("[data-screens-panel-editor]");

/** 構成要素を絞り込む検索欄。 */
export const search = (page: Page): Locator =>
  panel(page).getByRole("searchbox", { name: "構成要素を絞り込む" });

/** 画面の状態を選ぶ欄。 */
export const stateSelect = (page: Page): Locator =>
  panel(page).getByRole("combobox", { name: "状態" });

/** 仕様パネルの中の、name のボタン。 */
export const button = (page: Page, name: string): Locator =>
  panel(page).getByRole("button", { name });

/** 画面の状態の撮影の画像。 */
export const shotImage = (page: Page): Locator =>
  panel(page).locator("[data-screens-panel-shot] img");

/** 撮影の画像が無いときの表示。 */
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

/** Storybook が story を描く iframe。 */
export const preview = (page: Page): FrameLocator => page.frameLocator("#storybook-preview-iframe");

/** 「Story から選ぶ」の間、Story の全面を覆う層 */
export const selectionLayer = (page: Page): Locator =>
  preview(page).locator("#screens-panel-layer");

/** story の iframe の中の、testid の要素。 */
export const storyElement = (page: Page, testid: string): Locator =>
  preview(page).getByTestId(testid);
