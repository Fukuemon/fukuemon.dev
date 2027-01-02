import type { Locator, Page } from "@playwright/test";

// シリーズ「このサイトの記事で使われる構成要素」の記事 article-elements/body-and-figure に依存する。記事の本文を変えるときは、ここの指し方が見る語を残す。

/** 記事の本文の、列が少ない表の領域。「項目」の列の見出しで見分ける。 */
export const smallTable = (page: Page): Locator =>
  page
    .getByRole("region", { name: "表" })
    .filter({ has: page.getByRole("columnheader", { name: "項目" }) });

/** 記事の本文の、列が多い表の領域。「列 6」の列の見出しで見分ける。 */
export const wideTable = (page: Page): Locator =>
  page
    .getByRole("region", { name: "表" })
    .filter({ has: page.getByRole("columnheader", { name: "列 6" }) });

/** 記事の本文の、横に長い図の領域。`Expressive Code` の語で見分ける。 */
export const wideFigure = (page: Page): Locator =>
  page.getByRole("region", { name: "図" }).filter({ hasText: "Expressive Code" });

/** 記事の本文の、行が短いコードの `pre`。`web build` の語で見分ける。 */
export const shortCode = (page: Page): Locator =>
  page.locator(".expressive-code pre").filter({ hasText: "web build" });

/** 記事の本文の、行が長いコードの `pre`。`--devOutput` の語で見分ける。 */
export const longCode = (page: Page): Locator =>
  page.locator(".expressive-code pre").filter({ hasText: "--devOutput" });

/** marker の文字を含むコードの枠。 */
export const codeFrame = (page: Page, marker: string): Locator =>
  page.locator(".expressive-code").filter({ hasText: marker });

/** コードの枠の中のコピーのボタン。 */
export const copyButton = (frame: Locator): Locator =>
  frame.getByRole("button", { name: "クリップボードにコピーします" });

/** コードの枠の中の、横に送れる領域。 */
export const codeScroller = (frame: Locator): Locator => frame.locator("pre");

/** コピーの後に出る吹き出し。 */
export const copyFeedback = (frame: Locator): Locator => frame.locator(".feedback");

/** 記事に埋め込んだ実行環境の枠。 */
export const playgroundEmbedFrame = (page: Page): Locator =>
  page.locator(".playground-embed-frame");

/** 記事本文の見出し。Markdown 生成要素のため役割と名前で拾う。 */
export const articleHeading = (page: Page, name: string): Locator =>
  page.getByRole("heading", { name, exact: true });

/** 記事本文のリンク。Markdown 生成要素のため役割と名前で拾う。 */
export const articleLink = (page: Page, name: string): Locator =>
  page.getByRole("link", { name, exact: true });

/** 記事の実行環境の面。 */
export const articlePane = (page: Page): Locator =>
  page.getByRole("complementary", { name: "コードの実行環境" });

/** 本文と面の幅を変える仕切り。 */
export const articleSplit = (page: Page): Locator =>
  page.getByRole("separator", { name: "記事とコードの幅を変える" });

/** 書き換えを捨てて切り替えるかの確認。 */
export const discardDialog = (page: Page): Locator =>
  page.getByRole("dialog", { name: "変更を破棄して、別のコードに切り替えますか。" });

/** 全面の面の背後で inert になった本文も拾う。 */
export const mainIncludingHidden = (page: Page): Locator =>
  page.getByRole("main", { includeHidden: true });

/** 書き換えを捨てるかの確認の、「キャンセル」のボタン。 */
export const discardCancel = (page: Page): Locator =>
  discardDialog(page).getByRole("button", { name: "キャンセル" });

/** 書き換えを捨てるかの確認の、「破棄して切り替える」のボタン。 */
export const discardConfirm = (page: Page): Locator =>
  discardDialog(page).getByRole("button", { name: "破棄して切り替える" });

/** 記事に埋め込んだ枠の中の、受け取ったメッセージの一覧。枠は代わりのページ（`stubPlaygroundReceiver`）にする。 */
export const embedReceivedMessages = (page: Page): Locator =>
  page.frameLocator(".playground-embed-frame").getByRole("listitem");

/** バーの項目。`article` は記事に戻るボタン。 */
export const barPane = (
  page: Page,
  pane: "article" | "editor" | "preview" | "log" | "terminal" | "sql",
): Locator => page.getByTestId(`article-detail-bar-pane-${pane}`);

/** バーのペインのボタンを並べる帯。「記事」のボタンの親で指す。 */
export const paneBar = (page: Page): Locator => barPane(page, "article").locator("xpath=..");

/** バーの「保存」のボタン。 */
export const barSave = (page: Page): Locator => page.getByTestId("article-detail-bar-save");

/** バーのペインのボタンの印。 */
export const barPaneIcon = (page: Page, pane: Parameters<typeof barPane>[1]): Locator =>
  barPane(page, pane).locator("svg");

/** バーのペインのボタンの文字。 */
export const barPaneLabel = (page: Page, pane: Parameters<typeof barPane>[1], name: string) =>
  barPane(page, pane).getByText(name, { exact: true });

/** 面を閉じている間の「コード」のボタン。 */
export const codeOpen = (page: Page): Locator => page.getByTestId("article-detail-code-open");

/** 本文の最後の段落かリンク。末尾の余白の確認に使う。 */
export const mainLastText = (page: Page): Locator =>
  page.getByRole("main").locator("p:visible, a:visible").last();

/** バーの「実行」のボタン。 */
export const barRun = (page: Page): Locator => page.getByTestId("article-detail-bar-run");

/** 本文に出る、使えないペインの理由の吹き出し。 */
export const paneReason = (page: Page, reason: string): Locator =>
  page.locator("[data-why]").filter({ hasText: reason });

/** 本文の埋め込みのコードの、横に送れる `pre`。 */
export const codeBlocks = (page: Page): Locator => page.locator(".expressive-code pre");

/** PC の面を閉じるボタン。 */
export const paneDismiss = (page: Page): Locator =>
  page.getByRole("button", { name: "コードの画面を閉じる" });

/** 接続したスタブの枠が帯に出す、面を閉じるボタン。 */
export const frameDismiss = (page: Page): Locator =>
  page
    .frameLocator(".playground-embed-frame")
    .getByRole("button", { name: "コードの画面を閉じる" });

/** 読み進めた節のコードへ移るボタン。 */
export const sectionSwitch = (page: Page): Locator =>
  page.getByTestId("article-detail-section-switch");

/** 接続したスタブの枠が受け取ったメッセージの一覧。 */
export const frameReceived = (page: Page, type: string): Locator =>
  embedReceivedMessages(page).filter({ hasText: `"type":"${type}"` });

/** 接続したスタブの枠の中の入力欄。 */
export const frameCode = (page: Page): Locator =>
  page.frameLocator(".playground-embed-frame").getByRole("textbox", { name: "コード" });

/** JavaScript が無効なときに本文に出す案内。Playwright の文字の検索は noscript の中を拾わないので、要素で指す。 */
export const scriptNotice = (page: Page): Locator =>
  page.locator(".playground-code noscript p").first();

/** 記事の面とバーの根。画面のキーボードの状態を属性で持つ。 */
export const articlePlaygroundRoot = (page: Page): Locator =>
  page.locator("[data-article-playground]");

/** 枠の代わりのページ（`stubPlaygroundForm`）の、次のページへのリンク。 */
export const stubFrameLink = (page: Page): Locator =>
  page.frameLocator(".playground-embed-frame").getByRole("link", { name: "次のページ" });

/** 枠の代わりのページ（`stubPlaygroundForm`）の、「メモ」の入力欄。 */
export const stubFrameMemo = (page: Page): Locator =>
  page.frameLocator(".playground-embed-frame").getByRole("textbox", { name: "メモ" });

/** 面を閉じている間の、保存の失敗の吹き出し。役割を持たないので属性で指す */
export const saveFailureBubble = (page: Page): Locator => page.locator("[data-save-failure]");

/** 面を閉じている間の、保存の失敗の読み上げの領域 */
export const saveFailureAlert = (page: Page): Locator => page.getByRole("alert");

/** 面とバーを含むダイアログ。面が本文を覆う間だけある */
export const sheetDialog = (page: Page): Locator =>
  page.getByRole("dialog", { name: "コードの実行環境" });

/** ダイアログの中の「保存」 */
export const dialogSave = (page: Page): Locator =>
  sheetDialog(page).getByRole("button", { name: "保存" });

/** ダイアログの中の面 */
export const dialogPane = (page: Page): Locator => sheetDialog(page).locator("[data-pane]");

/** 接続したスタブの枠の見出し。接続を待たずに読み込みを確かめる */
export const embedFrameHeading = (page: Page): Locator =>
  page.frameLocator(".playground-embed-frame").getByRole("heading", { name: "スタブの枠" });

/** 仕切りの線 */
export const splitLine = (page: Page): Locator => page.locator("[data-split]");

/** 面。閉じている間は役割で引けないので、属性で引く */
export const sheetPane = (page: Page): Locator => page.locator("[data-pane]");

/** 記事とコードの幅を変える境目。 */
export const sheetPaneSplit = (page: Page): Locator =>
  page.getByRole("separator", { name: "記事とコードの幅を変える" });

/** 面の取っ手 */
export const sheetGrab = (page: Page): Locator => page.getByTestId("article-detail-sheet-height");

/** 取っ手の線 */
export const sheetGrabLine = (page: Page): Locator => sheetGrab(page).locator("span");

/** バーの「保存」の読み上げの説明。 */
export const barSaveStatus = (page: Page): Locator => page.locator("[data-save-status]");

/** 記事のページの body。末尾に取る余白の確認に使う。 */
export const articlePageBody = (page: Page): Locator => page.locator("body");

/** バーの「保存」と「実行」の行。 */
export const barActions = (page: Page): Locator => barSave(page).locator("xpath=..");

/** 記事の面の中にある、実行環境の枠 */
export const paneEmbedFrame = (page: Page): Locator =>
  page.locator("[data-pane] .playground-embed-frame");
