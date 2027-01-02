import type { FrameLocator, Locator, Page } from "@playwright/test";

/** エディタの本文。CodeMirror が作る要素には testid を付けられない。 */
export const editorContent = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-editor").locator(".cm-content");

/** SQL の入力欄の本文。 */
export const sqlContent = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-sql-query").locator(".cm-content");

/** SQL の入力欄の、補完の一覧。CodeMirror が作る要素には testid を付けられない。 */
export const sqlCompletionList = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-sql-query").locator(".cm-tooltip-autocomplete");

/** 端末の入力を受ける要素。xterm が作る。 */
export const terminalInput = (page: Page) =>
  page.getByTestId("playground-code-terminal").locator("textarea");

/** 下のパネルの「ターミナル」のタブ。 */
export const terminalTab = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-panel-tabs").getByRole("tab", { name: "ターミナル" });

/** 下のパネルの「ログ」のタブ。 */
export const logTab = (page: Page) =>
  page.getByTestId("playground-code-panel-tabs").getByRole("tab", { name: "ログ" });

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

/** ファイルの一覧の、name の項目。 */
export const treeItemNamed = (page: Page, name: string) =>
  page.getByTestId("playground-code-files").getByRole("treeitem", { name });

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
export const mainRegion = (page: Page) => page.getByRole("main");

/** 下のパネルのタブの並びの、name のタブ。 */
export const panelTab = (page: Page | FrameLocator, name: string | RegExp) =>
  page.getByTestId("playground-code-panel-tabs").getByRole("tab", { name });

/** エディタのカーソルの行。 */
export const editorActiveLine = (page: Page) =>
  page.getByTestId("playground-code-editor").locator(".cm-activeLine");

/** ファイルの一覧の、name の項目。 */
export const treeItem = (page: Page, name: string) => page.getByRole("treeitem", { name });

/** 開いているファイルの、最初のタブ。 */
export const firstFileTab = (page: Page) =>
  page.getByTestId("playground-code-file-tabs").getByRole("tab").first();

/** エディタのキーの列の、name のキー。 */
export const keyBarButton = (bar: Locator, name: string) =>
  bar.getByRole("button", { name, exact: true });

/** キーの列の「保存」と「実行」の、ボタンの名前の文字。 */
export const keyBarLabel = (button: Locator, name: string) =>
  button.getByText(name, { exact: true });

/** コードの入力欄の、text を含む行。 */
export const editorLine = (page: Page | FrameLocator, text: string) =>
  editorContent(page).locator(".cm-line", { hasText: text });

/** コードの入力欄を横に送る面。 */
export const editorScroller = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-editor").locator(".cm-scroller");

/** コードの入力欄の、カーソルの行の行番号の欄。 */
export const editorActiveLineNumber = (page: Page) =>
  page.getByTestId("playground-code-editor").locator(".cm-lineNumbers .cm-activeLineGutter");

/** コードの入力欄の、主のカーソル。 */
export const editorCursor = (page: Page) =>
  page.getByTestId("playground-code-editor").locator(".cm-cursor-primary");

/** コードの入力欄の、選んでいる検索の一致。 */
export const editorSelectedMatch = (page: Page) =>
  page.getByTestId("playground-code-editor").locator(".cm-searchMatch-selected");

/** エディタのキーの列の、横に送るキーの全部。 */
export const keyBarKeys = (bar: Locator) => bar.getByRole("group").getByRole("button");

/** 読み上げの status のうち、text を含むもの。 */
export const statusWith = (page: Page | FrameLocator, text: string) =>
  page.getByRole("status").filter({ hasText: text });

/** 検索パネルの検索の欄。CodeMirror のパネルなので testid を付けない。 */
export const searchInput = (page: Page) => page.getByRole("textbox", { name: "検索" });

/** ファイルの一覧の「新しいファイル」。 */
export const newFileButton = (page: Page) => page.getByRole("button", { name: "新しいファイル" });

/** ファイルの一覧で、作るファイルの名前の欄。 */
export const newFileInput = (page: Page) =>
  page.getByRole("textbox", { name: "新しいファイルの名前" });

/** 作るファイルの名前が、同じ場所の名前と重なるときの誤りの文。文の要素には testid が無い。 */
export const newFileError = (page: Page) =>
  page.getByTestId("playground-code-files").getByText("この場所に既にあります");

/** フォーカスのある入力欄。 */
export const focusedInput = (page: Page) => page.locator("input:focus");

/** 下のタブの「ターミナル」。 */
export const paneTerminalTab = (page: Page) =>
  paneTabs(page).getByRole("tab", { name: "ターミナル" });

/** 結果の表の、name のセル。 */
export const resultCell = (page: Page | FrameLocator, name: string) =>
  page.getByRole("cell", { name });

/** 結果の表の、キーボードで横に送れる領域。 */
export const resultScroller = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-sql-result").locator('[tabindex="0"]').first();

/** フォーカスのある要素。 */
export const focused = (page: Page | FrameLocator) => page.locator(":focus");

/** name のファイルのタブを閉じるボタン。 */
export const closeFileButton = (page: Page, name: string) => page.getByLabel(`${name} を閉じる`);

/** 「SQL の切り替え」の、name のタブ。 */
export const sqlSwitchTab = (page: Page | FrameLocator, name: string) =>
  page.getByTestId("playground-code-sql-switch").getByRole("tab", { name });

/** SQL だけの画面の、「エディタ」のタブ。 */
export const sqlEditorTab = (page: Page) =>
  page.getByTestId("playground-code-sql-tabs").getByRole("tab", { name: "エディタ" });

/** 開いているメニューの、index 番目の教材。 */
export const sampleOption = (page: Page, index: number) =>
  page.getByRole("menu").locator('[role^="menuitem"]').nth(index);

/** 帯の中の、ページの題。 */
export const headingInBand = (page: Page) =>
  page.locator("header").getByTestId("playground-code-heading");

/** 読み上げに出る、段 1 の見出し。 */
export const levelOneHeadings = (page: Page) => page.getByRole("heading", { level: 1 });

/** 下のタブの「プレビュー」。 */
export const panePreviewTab = (page: Page) =>
  paneTabs(page).getByRole("tab", { name: "プレビュー" });

/** テストが親の記事に置く、「記事の欄」の入力欄。 */
export const articleField = (page: Page) => page.getByLabel("記事の欄");

/** 見えている面の全体。 */
export const shownPane = (page: Page | FrameLocator) =>
  page.locator("[data-pane]:not([hidden])").first();

/** scope の中の、フォーカスのある要素。 */
export const focusedIn = (scope: Locator) => scope.locator(":focus");

/** 単独の SQL の画面の「結果」のタブ。 */
export const sqlResultTab = (page: Page) =>
  page.getByTestId("playground-code-sql-tabs").getByRole("tab", { name: "結果" });

/** ER 図を出す、縦と横に送る領域。 */
export const erPane = (page: Page | FrameLocator) => page.getByTestId("playground-code-er");

/** ER 図の SVG。Pele が作るので testid を付けられない。 */
export const erDrawing = (page: Page | FrameLocator) => erPane(page).locator("svg");

/** SQL の結果の欄。 */
export const sqlResult = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-sql-result");

/** 実行する前の案内の行。 */
export const sqlNotRunLines = (page: Page | FrameLocator) => sqlResult(page).getByRole("paragraph");

/** 「ER 図」のタブ。出る場所は配置で変わる。 */
export const erTab = (page: Page | FrameLocator) => page.getByRole("tab", { name: "ER 図" });

/** ER 図のテーブルの名前。Pele が作る SVG の文字なので、testid を付けられない。 */
export const erTableName = (page: Page | FrameLocator, name: string) =>
  erPane(page).getByText(name).first();

/** 結果の欄の表。 */
export const sqlResultTable = (page: Page | FrameLocator) => sqlResult(page).getByRole("table");

/** 結果の表の行。先頭は見出しの行である。 */
export const sqlResultRows = (page: Page | FrameLocator) => sqlResultTable(page).getByRole("row");

/** 結果の表の、行の数の見出し。 */
export const sqlResultCaption = (page: Page | FrameLocator) =>
  sqlResultTable(page).locator("caption");

/** 結果の欄の、件数と時間の行。 */
export const sqlResultSummary = (page: Page | FrameLocator) =>
  sqlResult(page).getByText(/で実行しました/);

/** 結果の欄の、text を含む文。 */
export const sqlResultText = (page: Page | FrameLocator, text: string) =>
  sqlResult(page).getByText(text);

/** SQL の入力欄の、中身が text の行。 */
export const sqlLineOf = (page: Page | FrameLocator, text: string) =>
  sqlContent(page).getByText(text, { exact: true });

/** 広い配置の、name のペインの境。 */
export const paneSeparator = (page: Page, name: string) => page.getByRole("separator", { name });

/** 狭い配置の、name のタブ。 */
export const paneTab = (page: Page | FrameLocator, name: string) =>
  paneTabs(page).getByRole("tab", { name });

/** 広い配置の、エディタの領域の全体。 */
export const editorRegion = (page: Page) =>
  page.getByRole("region", { name: "エディタ", exact: true });

/** 下のパネル。 */
export const panelTabs = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-panel-tabs");

/** 下のパネルのタブの並び。 */
export const panelTabList = (page: Page | FrameLocator) => panelTabs(page).getByRole("tablist");

/** 通知の件数のボタン。 */
export const noticeCount = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-notice-count");

/** 開いた通知の欄。 */
export const noticePanel = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-notice-panel");

/** 開いた通知の欄の、name のボタン。 */
export const noticeAction = (page: Page | FrameLocator, name: string) =>
  page.getByTestId("playground-code-notice-panel").getByRole("button", { name });

/** SQL の入力欄を置く領域。ペインの題を名前に持つ。 */
export const sqlRegion = (page: Page | FrameLocator) =>
  page.getByRole("region", { name: "SQL", exact: true });

/** SQL の入力欄。読み上げの名前は CodeMirror が付ける。 */
export const sqlTextbox = (page: Page | FrameLocator) =>
  page.getByRole("textbox", { name: "SQL", exact: true });

/** SQL の入力欄の「?」。 */
export const sqlHelpButton = (page: Page | FrameLocator) =>
  page.getByRole("button", { name: "SQL の入力欄の操作のヘルプ" });

/** エディタの「?」。 */
export const editorHelpButton = (page: Page | FrameLocator) =>
  page.getByRole("button", { name: "エディタの操作のヘルプ" });

/** 「?」が開いた説明。開いている間だけ、ボタンの aria-controls が指す。 */
export const helpPanel = async (scope: Page | FrameLocator, button: Locator) =>
  scope.locator(`[id="${(await button.getAttribute("aria-controls")) ?? ""}"]`);

/** 「SQL を実行」。 */
export const sqlRunButton = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-sql-run");

/** 「SQL の切り替え」のタブの帯。隠した帯は取れない。 */
export const sqlSwitchTabs = (page: Page | FrameLocator) =>
  page.getByRole("tablist", { name: "SQL の切り替え" });

/** 「SQL の切り替え」のタブの帯の要素。隠した帯も取れる。 */
export const sqlSwitchTabList = (page: Page) =>
  page.getByTestId("playground-code-sql-switch").getByRole("tablist", { includeHidden: true });

/** 「SQL の切り替え」で選んでいるタブ。 */
export const sqlSwitchSelectedTab = (page: Page) =>
  sqlSwitchTabList(page).getByRole("tab", { selected: true, includeHidden: true });

/** 記事のページの、教材の枠の要素。 */
export const articleFrameElement = (page: Page) => page.locator("iframe");

/** 「SQL を実行」のある行。行には testid が無い。 */
export const sqlRunRow = (page: Page | FrameLocator) => sqlRunButton(page).locator("..");

/** name のタブ。場所は問わない。 */
export const anyTab = (page: Page | FrameLocator, name: string) => page.getByRole("tab", { name });

/** name のタブの一覧。 */
export const namedTabList = (scope: Locator, name: string) => scope.getByRole("tablist", { name });

/** SQL の入力欄の行。CodeMirror が作る要素には testid を付けられない。 */
export const sqlLines = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-sql-query").locator(".cm-line");

/** SQL の入力欄の、縦に送る要素。 */
export const sqlScroller = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-sql-query").locator(".cm-scroller");

/** SQL の入力欄のカーソルの行。 */
export const sqlActiveLine = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-sql-query").locator(".cm-activeLine");

/** SQL の入力欄の面。 */
export const sqlInputBody = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-sql-query");

/** SQL だけの画面の「保存」。 */
export const saveButton = (page: Page | FrameLocator) => page.getByTestId("playground-code-save");

/** キーの列の「キーボードを閉じる」。 */
export const keyBarClose = (page: Page) => page.getByRole("button", { name: "キーボードを閉じる" });

export const bannerRegion = (page: Page) => page.getByRole("banner");

const siteNavigation = (page: Page) =>
  page.getByRole("navigation", { name: "サイト内ナビゲーション" });

export const bannerHeading = (page: Page) => bannerRegion(page).getByRole("heading", { level: 1 });

export const siteNavigationLinks = (page: Page) => siteNavigation(page).getByRole("link");

/** ロゴの絵。押せる範囲でなく、絵の高さを測るときに使う。 */
export const siteLogoSign = (page: Page) =>
  siteNavigation(page).getByRole("link", { name: "Fukuemon" }).locator("svg");

export const siteListLink = (page: Page) =>
  siteNavigation(page).getByRole("link", { name: "プレイグラウンドの一覧へ" });

export const openMenu = (page: Page) => page.getByRole("menu");

/** 下のパネルの「畳む」「開く」のボタン。 */
export const panelFold = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-panel-fold");

/** 下のパネルを畳んでいる間の、エラーの件数のボタン。 */
export const panelErrors = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-panel-errors");

/** ログのペイン。 */
export const logPane = (page: Page | FrameLocator) => page.getByTestId("playground-code-log");

/** 「実行」のボタン。 */
export const runButton = (page: Page | FrameLocator) => page.getByTestId("playground-code-run");

/** 下のパネルの高さを変える仕切り。 */
export const panelSeparator = (page: Page | FrameLocator) =>
  page.getByRole("separator", { name: "ターミナルの高さ" });

/** スマホと高さの低い画面の「ログ」のタブ。 */
export const narrowLogTab = (page: Page | FrameLocator) =>
  page.getByRole("tab", { name: "ログ" }).first();

/** コンソールのペインの記録。 */
export const consolePane = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-console");

/** 起動の段階、起動の案内、実行待ちの案内。 */
export const startupSteps = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-startup-steps");
export const bootingNotice = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-booting");
export const waitingRunNotice = (page: Page) => page.getByTestId("playground-code-waiting-run");

/** プレビューの帯と枠。 */
export const previewFrame = (page: Page) => page.getByTestId("playground-code-preview");
export const toolbarMenu = (page: Page | FrameLocator) => page.getByTestId("playground-code-menu");
export const restartMenuItem = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-menu-restart");
export const previewReload = (page: Page) => page.getByTestId("playground-code-reload");
export const previewUrl = (page: Page | FrameLocator) => page.getByTestId("playground-code-url");
export const placeholderLines = (page: Page) => page.locator("[data-placeholder-lines]");

/** 起動の段階の 1 つずつ。 */
export const startupStepItems = (page: Page | FrameLocator) =>
  startupSteps(page).getByRole("listitem");

/** 画面の文。 */
export const textOnPage = (page: Page | FrameLocator, text: string) => page.getByText(text);

/** 下のパネルの、name のタブの中身に出る知らせの領域。 */
export const panelNotice = (page: Page, name: string) =>
  panelTabs(page).getByRole("region", { name: `${name}の知らせ` });

/** name のタブの知らせの中の、起動に失敗したときに使えるブラウザを案内する文。 */
export const panelNoticeBrowsers = (page: Page, name: string) =>
  panelNotice(page, name).getByText("PC の Chrome か Edge");

/** Toast の「ログを見る」。 */
export const showLogButton = (toast: Locator) => toast.getByRole("button", { name: "ログを見る" });

/** 狭い配置の、面に重ねた下の帯。帯には testid が無い。 */
export const bottomBar = (page: Page, tabsTestId: string) =>
  page.locator('[data-toast-avoid="bottom"]').filter({ has: page.getByTestId(tabsTestId) });

/** 本文の行。CodeMirror が作る要素には testid を付けられない。 */
export const editorLines = (page: Page) =>
  page.getByTestId("playground-code-editor").locator(".cm-line");

/** 見えている面の中の、補助のキーの行。 */
export const terminalKeys = (page: Page) => page.getByTestId("playground-code-terminal-keys");

/** ログの行。 */
export const logRows = (page: Page) => logLines(page).locator(":scope > div");

/** 文が text の要素の、最後のもの。 */
export const lastText = (page: Page, text: string | RegExp) => page.getByText(text).last();

/** HTTP の一覧の行。 */
export const httpRow = (page: Page, url: string) =>
  page.getByTestId("playground-code-http-list").getByRole("button", { name: url });

/** HTTP の詳細の中の、name のヘッダの名前。 */
export const httpHeader = (page: Page, name: string) =>
  page.getByTestId("playground-code-http-detail").getByText(name, { exact: true }).last();

/** テーブルの一覧の、name のテーブルの名前。 */
export const tableName = (page: Page | FrameLocator, name: string) =>
  page.getByTestId(`playground-code-table-name-${name}`);

/** 開いたメニューの項目。 */
export const menuItems = (page: Page) => page.getByRole("menu").locator('[role^="menuitem"]');

/** 保存の失敗の通知。通知には testid が無い。 */
export const failureToast = (page: Page) =>
  page.locator("[data-toast-viewport]").getByRole("region", { name: /保存できませんでした/ });

/** SQL だけの画面の、下のタブ。 */
export const sqlTab = (page: Page, name: string) =>
  page.getByTestId("playground-code-sql-tabs").getByRole("tab", { name });

/** 中身を描く面。見えている data-pane の直下の要素。 */
export const shownPaneContent = (page: Page) =>
  page.locator("[data-pane]:not([hidden]) > *").first();

/** name のペインの、中身の代わりに出るエラーの知らせの領域。 */
export const paneFailure = (page: Page | FrameLocator, name: string) =>
  page.getByRole("region", { name: `${name}の知らせ`, exact: true });

/** paneFailure の領域の中の、題と文を囲む知らせ。 */
export const paneFailureNotice = (page: Page | FrameLocator, name: string) =>
  paneFailure(page, name).getByRole("alert");

/** SQL の結果の「1 ページの行数」。 */
export const sqlPageSize = (scope: Page | FrameLocator) =>
  scope.getByTestId("playground-code-sql-page-size");

/** ログの面の中の、コンソールやネットワークのタブ。 */
export const logViewTab = (page: Page, name: RegExp) => page.getByRole("tab", { name });

/** ER 図の絵。 */
export const erDiagram = (page: Page) => erPane(page).locator("svg");

/** 下のタブの「エディタ」の面。帯の後ろまで伸びる。 */
export const editorPane = (page: Page) => page.locator('[data-pane="editor"]');

/** 開いているダイアログ。 */
export const openDialog = (scope: Page | FrameLocator) => scope.locator("dialog[open]");

/** HTTP の一覧の中身の領域。 */
export const httpList = (page: Page) =>
  page.getByTestId("playground-code-http-list").locator("ul, ol").first();

/** HTTP の一覧と詳細の間の仕切り。 */
export const httpSeparator = (page: Page) =>
  page.getByRole("separator", { name: /^HTTP の一覧の/ });

/** HTTP の詳細を置く、仕切りの下の領域。SplitPane の領域には testid が無い。 */
export const httpDetailArea = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-http-detail").locator("..");

/** HTTP の一覧の、見えている面を塗る ToolPane。 */
export const httpListSurface = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-http-list").locator("section").first();

/** HTTP の詳細の、見えている面を塗る ToolPane。 */
export const httpDetailSurface = (page: Page | FrameLocator) =>
  page.getByTestId("playground-code-http-detail").locator("section").first();

/** ページの文書の根の要素 */
export const documentRoot = (scope: Page | FrameLocator) => scope.locator("html");

/** ヘッダのサンプルの名前の文の部分。 */
export const sampleName = (page: Page) =>
  page.getByTestId("playground-code-sample-menu").locator("span").first();

/** 文字の面の、出力の文。 */
export const terminalText = (page: Page) => page.getByTestId("playground-code-terminal-text");

/** 文字の面を閉じる「ターミナルに戻る」。 */
export const terminalTextClose = (page: Page) =>
  page.getByTestId("playground-code-terminal-text-close");

/** ファイルを選ぶ「ファイル」。 */
export const filePicker = (page: Page) => page.getByTestId("playground-code-file-picker");

/** ターミナルの補助のキーの「選択」。 */
export const terminalSelectKey = (page: Page) =>
  page.getByTestId("playground-code-terminal-key-select");

/** ヘッダの、押せる要素の全部。 */
export const headerControls = (page: Page) =>
  page
    .locator("header")
    .filter({ has: page.getByTestId("playground-code-menu") })
    .locator("a, button:visible");

/** ファイルのタブの帯の「ファイル」「保存」「?」。 */
export const fileBarControls = (page: Page) => [
  filePicker(page),
  page.getByTestId("playground-code-save"),
  page.getByRole("button", { name: "エディタの操作のヘルプ" }),
];

/** ヘッダの、一覧へ戻るリンク。 */
export const backLink = (page: Page) => page.getByTestId("playground-code-header-list");

/** サンプルを切り替えるメニューのボタン。 */
export const sampleMenu = (page: Page) => page.getByTestId("playground-code-sample-menu");

/** ファイルのタブの帯の「差分」。 */
export const diffButton = (page: Page) => page.getByTestId("playground-code-diff");

/** ヘッダの、明るさを選ぶボタン。 */
export const themeButton = (page: Page) => page.getByRole("button", { name: /^明るさ:/ });

/** 「実行」を囲み、左右の余白を持つ要素。 */
export const runButtonFrame = (frame: FrameLocator) => runButton(frame).locator("..");

/** 記事の枠のバー。 */
export const embeddedToolbar = (frame: FrameLocator) =>
  frame.getByTestId("playground-code-toolbar");
