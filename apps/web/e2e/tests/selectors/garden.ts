import type { Page } from "@playwright/test";

export const htmlElement = (page: Page) => page.locator("html");

export const stations = (page: Page) => page.getByTestId(/^top-garden-station-\d+$/);

export const navButtons = (page: Page) => page.getByTestId("top-garden-stations").locator("button");

export const mainCards = (page: Page) => page.locator("main [data-garden-card]");

export const currentCards = (page: Page) => page.locator("[data-garden-card].is-current");

export const notCurrentCards = (page: Page) => page.locator("[data-garden-card]:not(.is-current)");

export const styledCards = (page: Page) => page.locator("[data-garden-card][style]");

export const draggableCards = (page: Page) => page.locator("[data-garden-card][draggable]");

/** イントロの墨の絵の SVG。SVG の文字列はハッシュのテストが固定しているので、testid を足さずに class で拾う */
export const inkSvg = (page: Page) => page.locator(".ink-svg");

/** 和紙の文を置く CSS3DRenderer の層。three が作る要素で testid を付けられないので、場面のコードが付けるクラスで拾う */
export const cardsLayer = (page: Page) => page.locator(".garden-cards");

/** プロフィールの h1。アクセシビリティツリーに h1 の役割で載ることを確かめるので、役割で拾う */
export const profileHeading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Fukuemon" });

/** 経歴のセクション見出し */
export const careerHeading = (page: Page) => page.getByRole("heading", { level: 2, name: "経歴" });

/** ポートフォリオのセクション見出し */
export const portfolioHeading = (page: Page) =>
  page.getByRole("heading", { level: 2, name: "ポートフォリオ" });

/** 経歴の details 要素 */
export const careerDetails = (page: Page) =>
  page.getByTestId("top-garden-career").locator("details");

/** 経歴の本文のまとまり。余白を描く要素で、testid を持たないので属性で拾う */
export const careerBody = (page: Page) =>
  page.getByTestId("top-garden-career").locator("div[data-garden-margin]");

/** 新しい庭で不透明度を変える本文の外枠。testid を持たないので属性で拾う */
export const gardenContent = (page: Page) => page.locator("[data-garden-content]");

/** 経歴の開いている詳細の、最初の段落 */
export const openCareerParagraph = (page: Page) =>
  careerDetails(page).and(page.locator("[open]")).locator("p").first();

/** 巻末の 2 文字の印 */
export const colophonSeal = (page: Page) =>
  page.getByTestId("top-garden-colophon").locator("[data-colophon-seal]");

/** 巻末の終わりの文 */
export const colophonMessage = (page: Page) =>
  page.getByTestId("top-garden-colophon").locator("[data-colophon-message]");

/** meta description */
export const metaDescription = (page: Page) => page.locator('meta[name="description"]');

/** 経歴の行の、詳細を開閉する summary。行ごとの testid で順に拾う */
export const careerSummaries = (page: Page) => page.getByTestId(/^top-garden-career-item-\d+$/);

/** プロフィールの和紙の GitHub と X のリンク。アイコンだけのリンクに名前が付いていることも確かめるので、役割と名前で拾う */
export const profileLinks = (page: Page) =>
  page.getByTestId("top-garden-profile").getByRole("link", { name: /^(GitHub|X)$/ });

/** ページの本文のランドマーク。WCAG 2.4.1 をランドマークと見出しで満たすことを確かめるので、役割で拾う */
export const mainLandmark = (page: Page) => page.getByRole("main");

/** ページの h1。ランドマークと同じく、アクセシビリティツリーでの役割を確かめるので、役割で拾う */
export const pageHeadings = (page: Page) => page.getByRole("heading", { level: 1 });
