import type { Page } from "@playwright/test";

/**
 * ライトとダークの値を、開く前に保存した状態にする。キーは `packages/ui/src/platform/color-theme.ts` の `fd-theme`。
 * 開くたびに動くが、まだ保存していないときだけ書く。
 */
export const presetTheme = (page: Page, value: string) =>
  page.addInitScript((theme) => {
    if (localStorage.getItem("fd-theme") === null) localStorage.setItem("fd-theme", theme);
  }, value);
