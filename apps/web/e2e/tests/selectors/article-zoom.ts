import type { Page } from "@playwright/test";

const body = (page: Page) => page.getByTestId("article-detail-body");

/** 本文の「大きく見る」のボタンすべて */
export const zoomButtons = (page: Page) => page.getByRole("button", { name: /を大きく見る$/ });

/** 図と画像ごとのボタン。読み上げの名前に代わりの文が入ることを確かめるので、役割で拾う */
export const diagramFileButton = (page: Page) =>
  page.getByRole("button", { name: "横に長い図の例 を大きく見る" });
export const photoButton = (page: Page) =>
  page.getByRole("button", { name: "画面の例 を大きく見る" });
export const inlineDiagramButton = (page: Page) =>
  page.getByRole("button", { name: "図を大きく見る" });

/** 画像のファイルの SVG の図 */
export const diagramFile = (page: Page) => body(page).getByRole("img", { name: "横に長い図の例" });

/** ページに埋め込む図。SVG の要素は testid を持たないので class で拾う */
export const inlineDiagram = (page: Page) => body(page).locator("svg.pele").first();

/** 図の中の文字。Mermaid のノードの文字で拾う */
export const inlineDiagramText = (page: Page, text: string) =>
  inlineDiagram(page).locator("text", { hasText: text });

/** 図の中のリンク */
export const inlineDiagramLink = (page: Page) => inlineDiagram(page).locator("a");

/** 題を持つ埋め込みの図のボタン */
export const titledDiagramButton = (page: Page) =>
  page.getByRole("button", { name: "公開までの流れ を大きく見る" });

/** リンクを付けた画像 */
export const linkedImage = (page: Page) =>
  body(page).getByRole("link", { name: "シリーズの前後のリンクの記事へ" });

export const linkedImageButtons = (page: Page) => linkedImage(page).getByRole("button");

export const zoomDialog = (page: Page) => page.getByRole("dialog");
export const zoomClose = (page: Page) => zoomDialog(page).getByRole("button", { name: "閉じる" });
export const zoomImage = (page: Page) => zoomDialog(page).getByRole("img");
export const zoomInlineDiagram = (page: Page) => zoomDialog(page).locator("svg.pele");
export const zoomFocused = (page: Page) => zoomDialog(page).locator(":focus");
export const zoomScroller = (page: Page) => zoomDialog(page).getByRole("group");

/** テストが本文に足した画像のボタン */
export const addedFigureButton = (page: Page) =>
  page.getByRole("button", { name: "足した画像 を大きく見る" });

/** 本文の「エディタで開く」ボタン */
export const openInEditor = (page: Page) => page.getByRole("button", { name: "エディタで開く" });

/** 面が開いている間の `html`。閉じる動きの間も面は見えるので、開閉は属性で読む */
export const pageWithPane = (page: Page) => page.locator("html[data-article-pane]");
