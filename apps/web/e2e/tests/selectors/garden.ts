import type { Locator, Page } from "@playwright/test";

export const htmlElement = (page: Page) => page.locator("html");

export const gardenStage = (page: Page) => page.getByTestId("top-garden-stage");

export const stations = (page: Page) => page.getByTestId(/^top-garden-station-\d+$/);

export const mainCards = (page: Page) => page.locator("main [data-garden-card]");

/** イントロの墨の絵の SVG。SVG の文字列はハッシュのテストが固定しているので、testid を足さずに class で拾う */
export const inkSvg = (page: Page) => page.locator(".ink-svg");

/** 墨の絵の線の層。遠景、中景、近景の線 */
export const inkLineLayers = (page: Page) =>
  [".far", ".mid", ".near .lines"].map((layer) => inkSvg(page).locator(layer));

/** プロフィールの h1。アクセシビリティツリーに h1 の役割で載ることを確かめるので、役割で拾う */
export const profileHeading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Fukuemon" });

/** 経歴のセクション見出し */
export const careerHeading = (page: Page) => page.getByRole("heading", { level: 2, name: "経歴" });

/** ポートフォリオのセクション見出し */
export const portfolioHeading = (page: Page) =>
  page.getByRole("heading", { level: 2, name: "ポートフォリオ" });

/** 経歴の年表の項目の details 要素。年表の下の「ほかの N 件」は含まない */
export const careerDetails = (page: Page) =>
  page
    .getByTestId("top-garden-career")
    .locator("details")
    .filter({ has: page.getByTestId(/^top-garden-career-item-\d+$/) });

/** 経歴の本文のまとまり。余白を描く要素で、testid を持たないので属性で拾う */
export const careerBody = (page: Page) =>
  page.getByTestId("top-garden-career").locator("div[data-garden-margin]");

/** 庭で不透明度を変える本文の外枠。testid を持たないので属性で拾う */
export const gardenContent = (page: Page) => page.locator("[data-garden-content]");

/** 経歴の開いている詳細の、最初の段落 */
export const openCareerParagraph = (page: Page) =>
  careerDetails(page).and(page.locator("[open]")).locator("p").first();

/** meta description */
export const metaDescription = (page: Page) => page.locator('meta[name="description"]');

/** 経歴の行の、詳細を開閉する summary。行ごとの testid で順に拾う */
export const careerSummaries = (page: Page) => page.getByTestId(/^top-garden-career-item-\d+$/);

/** プロフィールの GitHub と X のリンク。アイコンだけのリンクに名前が付いていることも確かめるので、役割と名前で拾う */
export const profileLinks = (page: Page) =>
  page.getByTestId("top-garden-profile").getByRole("link", { name: /^(GitHub|X)$/ });

/** プロフィールの項目名。項目名と値の対応がアクセシビリティツリーに載ることを確かめるので、役割で拾う */
export const profileTerms = (page: Page) =>
  page.getByTestId("top-garden-profile").getByRole("term");

/** ページの本文のランドマーク。WCAG 2.4.1 をランドマークと見出しで満たすことを確かめるので、役割で拾う */
export const mainLandmark = (page: Page) => page.getByRole("main");

/** ページの h1。ランドマークと同じく、アクセシビリティツリーでの役割を確かめるので、役割で拾う */
export const pageHeadings = (page: Page) => page.getByRole("heading", { level: 1 });

/** 移動帯の透過ガラスの面 */
export const stationsBar = (page: Page) => page.getByTestId("top-garden-stations-bar");

/** 歯車の透過ガラスの面。庭を出していないトップでは箱を持たない */
export const settingsSurface = (page: Page) => page.getByTestId("top-garden-settings-surface");

/** プロフィールの本文のまとまり。余白を描く要素で、testid を持たないので属性で拾う */
export const profileText = (page: Page) =>
  page.getByTestId("top-garden-profile").locator("[data-garden-margin]").first();

/** 経歴の中の、見出しと同じ名前の一覧の 1 件ずつ。見出しとの対応がアクセシビリティツリーに載ることを確かめるので、役割で拾う */
export const achievementListItems = (page: Page, heading: "執筆") =>
  page.getByTestId("top-garden-career").getByRole("list", { name: heading }).getByRole("listitem");

/** 経歴の中の一覧の見出し。一覧の見出しが増えていないことを確かめるので、役割で拾う */
export const achievementHeadings = (page: Page) =>
  page.getByTestId("top-garden-career").getByRole("heading", { level: 3 });

/** 経歴の中の一覧の 1 件 */
export const achievementItems = (page: Page) =>
  page.getByTestId(/^top-garden-achievement-writings-\d+$/);

/** 経歴の中の一覧の 1 件のリンク。1 件が 1 つのリンクになることを確かめるので、役割で拾う */
export const achievementLinks = (items: Locator) => items.getByRole("link");

/** 一覧の残りを開閉する行 */
export const achievementMores = (page: Page) =>
  page.getByTestId(/^top-garden-more-achievements-.+$/);

/** ポートフォリオの作品の項目 */
export const workItems = (page: Page) => page.getByTestId(/^top-garden-work-\d+$/);

/** 作品の題。見出しの段がアクセシビリティツリーに載ることを確かめるので、役割で拾う */
export const workHeadings = (page: Page) => workItems(page).getByRole("heading", { level: 3 });

/** 作品の項目の中のリンク */
export const workLinks = (items: Locator) => items.getByRole("link");

/** 移動帯の項目のアイコン。読み上げに出さない絵なので、要素の名前で拾う */
export const stationIcon = (page: Page, index: number) => stations(page).nth(index).locator("svg");

/** 移動帯の項目の文字。縮んだ形で隠すのはこの要素なので、要素の名前で拾う */
export const stationLabel = (page: Page, index: number) =>
  stations(page).nth(index).locator("span");

/** 巻末のリンク。最後の 1 件が下の帯に隠れないことを確かめるので、役割で拾う */
export const colophonLinks = (page: Page) =>
  page.getByTestId("top-garden-colophon").getByRole("link");

/** プロフィールのアイコンの画像。代替テキストがアクセシビリティツリーに載るので、役割で拾う */
export const profileAvatar = (page: Page) =>
  page.getByTestId("top-garden-profile").getByRole("img", { name: "Fukuemon のアイコン" });

/** 経歴のセクション。プロフィールの次のセクション */
export const careerSection = (page: Page) => page.getByTestId("top-garden-career");
