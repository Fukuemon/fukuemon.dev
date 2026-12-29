import type { Locator, Page } from "@playwright/test";

/** 一覧の行の中の文字。行の中の要素は LinkRow が描き、testid を持たないので、文字で拾う。 */
export const rowText = (row: Locator, text: string) => row.getByText(text, { exact: true });

/** 「コードを動かす」の h2 の見出し。見出しの役割とレベルを確かめるために、役割で拾う。 */
export const codeHeading = (page: Page) =>
  page.getByRole("heading", { level: 2, name: "コードを動かす" });

/** 「コードを動かす」の分類の領域。section は testid を持たないので、見出しの名前で拾う。 */
export const codeGroup = (page: Page) => page.getByRole("region", { name: "コードを動かす" });
