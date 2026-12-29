import type { Locator } from "@playwright/test";

/** 一覧の行の中の文字。行の中の要素は LinkRow が描き、testid を持たないので、文字で拾う。 */
export const rowText = (row: Locator, text: string) => row.getByText(text, { exact: true });
