import type { FrameLocator, Page } from "@playwright/test";

/** エディタの本文。CodeMirror が作る要素には testid を付けられない。 */
export const editorContent = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-editor").locator(".cm-content");

/** SQL の入力欄の本文。 */
export const sqlContent = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-sql-query").locator(".cm-content");

/** 端末の入力を受ける要素。xterm が作る。 */
export const terminalInput = (page: Page) =>
  page.getByTestId("playground-code-terminal").locator("textarea");

/** 下のパネルの「ターミナル」のタブ。 */
export const terminalTab = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-panel-tabs").getByRole("tab", { name: "ターミナル" });

/** 下のパネルの「ログ」のタブ。「ログ」の中にも同じ名前のタブがあるので、先頭を取る。 */
export const logTab = (page: Page) =>
  page.getByTestId("playground-code-panel-tabs").getByRole("tab", { name: "ログ" }).first();

/** ログの中で、出力の文字が text の最初の並び。色は並びごとの要素が持つ。 */
export const logText = (page: Page, text: string) =>
  logLines(page).getByText(text, { exact: true }).first();

/** 端末の文字の面。xterm が作り、文字の色を持つ。 */
export const terminalRows = (page: Page) =>
  page.getByTestId("playground-code-terminal").locator(".xterm-rows");

/** ログの行の面。 */
export const logLines = (page: Page) => page.getByTestId("playground-code-log-lines");

/** ファイルの一覧の、最初の項目。 */
export const firstTreeItem = (page: Page) =>
  page.getByTestId("playground-code-files").getByRole("treeitem").first();

/** 通知と状態の行を含むページ全体。 */
export const pageBody = (page: Page) => page.locator("body");

/** 「…」を持つページのヘッダ。ページのヘッダには testid が無い。 */
export const pageHeader = (page: Page) =>
  page.locator("header").filter({ has: page.getByTestId("playground-code-menu") });

/** 埋め込みの iframe の本文。 */
export const embeddedBody = (frame: FrameLocator) => frame.locator("body");

/** 埋め込みの iframe の中で、フォーカスのある要素。 */
export const embeddedFocus = (frame: FrameLocator) => frame.locator(":focus");

/** html の要素。選んだ配色の属性を持つ。 */
export const rootElement = (page: Page | FrameLocator) => page.locator(":root");

/** エディタの面。CodeMirror が作る要素には testid を付けられない。 */
export const editorSurface = (page: Page) =>
  page.getByTestId("playground-code-editor").locator(".cm-editor");

/** 端末の面。xterm が作る。 */
export const terminalSurface = (page: Page) =>
  page.getByTestId("playground-code-terminal").locator(".xterm-scrollable-element");

/** 狭い配置の、ペインを切り替えるタブの並び。 */
export const paneTabs = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-mobile-tabs");

/** 端末のペイン。 */
const terminalPane = (page: Page | FrameLocator) => page.getByTestId("playground-code-terminal");

/** 端末の入力を受ける要素。枠の中でも読む。 */
export const terminalTextarea = (page: Page | FrameLocator) =>
  terminalPane(page).locator("textarea");

/** 下の縦か横のタブの「ログ」。 */
export const paneLogTab = (page: Page | FrameLocator) =>
  paneTabs(page).getByRole("tab", { name: "ログ" });

/** ページの本文の地。テストの都合で testid を付けない。 */
export const mainRegion = (page: Page) => page.locator("main");

/** 下のパネルのタブの並びの、name のタブ。「ログ」の中にも同じ名前のタブがあるので、先頭を取る。 */
export const panelTab = (page: Page | FrameLocator, name: string) =>
  page.getByTestId("playground-code-panel-tabs").getByRole("tab", { name }).first();

/** エディタのカーソルの行。 */
export const editorActiveLine = (page: Page) =>
  page.getByTestId("playground-code-editor").locator(".cm-activeLine");

/** ファイルの一覧の、name の項目。 */
export const treeItem = (page: Page, name: string) => page.getByRole("treeitem", { name });

/** 開いているファイルの、最初のタブ。 */
export const firstFileTab = (page: Page) =>
  page.getByTestId("playground-code-file-tabs").getByRole("tab").first();
