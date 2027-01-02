import type { FrameLocator, Page } from "@playwright/test";

/** 記事に埋め込んだ、`apps/playground` の枠の中身。 */
export const realFrame = (page: Page): FrameLocator => page.frameLocator(".playground-embed-frame");

/** 枠の中の、教材の URL を持つ iframe。 */
export const realFrameElement = (page: Page) => page.locator(".playground-embed-frame");

/** 枠の中のログの種類のタブ。 */
export const frameLog = (frame: FrameLocator) => frame.getByTestId("playground-code-log-tabs");

/** 枠の中のプレビューの URL の欄。サーバーが待ち受ける前から、プレビューのペインに出る。 */
export const framePreview = (frame: FrameLocator) => frame.getByTestId("playground-code-url");

/** 枠の中の状態の行。 */
export const frameStatusBar = (frame: FrameLocator) =>
  frame.getByTestId("playground-code-status-bar");

/** 枠の「保存」。 */
export const frameSave = (frame: FrameLocator) => frame.getByTestId("playground-code-save");

/** 枠の「実行」。 */
export const frameRun = (frame: FrameLocator) => frame.getByTestId("playground-code-run");

/** 枠の帯の右端の、記事の面を閉じる「✕」。 */
export const frameClose = (frame: FrameLocator) => frame.getByTestId("playground-code-close-pane");

/** 枠の中の教材名の帯。 */
export const frameBand = (frame: FrameLocator) => frame.getByTestId("playground-code-toolbar");

/** 枠の中の下のタブの並び。 */
export const framePanelTabs = (frame: FrameLocator) =>
  frame.getByTestId("playground-code-panel-tabs");

/** 下のタブの `name` のタブ。 */
export const framePanelTab = (frame: FrameLocator, name: string) =>
  framePanelTabs(frame).getByRole("tab", { name });

/** 枠の中の SQL の「実行」。 */
export const frameSqlRun = (frame: FrameLocator) => frame.getByTestId("playground-code-sql-run");

/** 枠の中の SQL の結果。 */
export const frameSqlResult = (frame: FrameLocator) =>
  frame.getByTestId("playground-code-sql-result");

/** 枠の中の教材名の帯の、教材の名前と「…」と、開いたメニューの項目 */
export const frameBandName = (frame: FrameLocator) =>
  frame.getByTestId("playground-code-toolbar").getByText("node-server", { exact: true });

export const frameMenu = (frame: FrameLocator) => frame.getByTestId("playground-code-menu");

export const frameMenuItem = (frame: FrameLocator, id: string) =>
  frame.getByTestId(`playground-code-menu-${id}`);

/** 枠の中のエディタの行 */
export const frameCodeLines = (frame: FrameLocator) =>
  frame.getByTestId("playground-code-editor").locator(".cm-line");

export const frameCodeScroller = (frame: FrameLocator) =>
  frame.getByTestId("playground-code-editor").locator(".cm-scroller");

/** 狭い SQL の枠の上端に並ぶ「エディタ」「結果」などのタブ */
export const frameSqlTopTab = (frame: FrameLocator, name: string) =>
  frame.getByRole("tab", { name, exact: true });

/** 枠の中の教材名の帯。 */
export const frameToolbar = (frame: FrameLocator) => frame.getByTestId("playground-code-toolbar");

/** 枠の中のファイルのタブ。 */
export const frameFileTabs = (frame: FrameLocator) =>
  frame.getByTestId("playground-code-file-tabs");

/** 枠の中の、縦か横のペインのタブ。 */
export const framePaneTabs = (frame: FrameLocator) =>
  frame.getByTestId("playground-code-mobile-tabs");

/** 枠の中のエディタの、カーソルの行。 */
export const frameActiveLine = (frame: FrameLocator) =>
  frame.getByTestId("playground-code-editor").locator(".cm-activeLine");

/** 枠の中の Toast。 */
export const frameToast = (frame: FrameLocator) => frame.getByTestId("playground-code-toast");

/** SQL の入力欄のカーソルの行と、送る要素 */
export const frameSqlActiveLine = (frame: FrameLocator) =>
  frame.getByTestId("playground-code-sql-query").locator(".cm-activeLine");

export const frameSqlScroller = (frame: FrameLocator) =>
  frame.getByTestId("playground-code-sql-query").locator(".cm-scroller");

/** 枠の中の、ペインのタブの `name` のタブ */
export const framePaneTab = (frame: FrameLocator, name: string) =>
  framePaneTabs(frame).getByRole("tab", { name });

/** 枠の中の SQL の入力欄 */
export const frameSqlInput = (frame: FrameLocator) =>
  frame.getByTestId("playground-code-sql-query");

/** SQL だけの教材の枠の、入力欄のファイルのタブ。低い横向きの入力中は隠れる */
export const frameSqlFileTab = (frame: FrameLocator) =>
  frame.getByRole("tab", { name: "query.sql" });

/** 枠の中のページの body。枠の中の document を読むときに使う。 */
export const frameBody = (frame: FrameLocator) => frame.locator("body");

/** 枠の文書の根の要素。 */
export const frameRoot = (frame: FrameLocator) => frame.locator("html");

/** 枠の中の、ネットワークの一覧の行。 */
export const frameHttpRows = (frame: FrameLocator) =>
  frame.getByTestId("playground-code-http-list").getByRole("button");

/** 枠の中の、ログの種類の「ネットワーク」のタブ。 */
export const frameNetworkTab = (frame: FrameLocator) =>
  frame.getByRole("tab", { name: /^ネットワーク/ });

/** 枠の中の SQL の結果の、表と表の下の操作をまとめた要素。 */
export const frameSqlResultBody = (frame: FrameLocator) =>
  frameSqlResult(frame).locator(":scope > div > div").last();

/** 枠の中の、テーブルの一覧のテーブル名。教材が持つテーブルも含む。 */
export const frameTableNames = (frame: FrameLocator) =>
  frame.getByTestId(/^playground-code-table-name-/);

/** 枠の中の、エディタのキーの段 */
export const frameKeyBar = (frame: FrameLocator) => frame.getByTestId("playground-code-key-bar");

/** キーの段の、横に送るキーの並び */
export const frameKeyBarScroller = (frame: FrameLocator) => frameKeyBar(frame).getByRole("group");
