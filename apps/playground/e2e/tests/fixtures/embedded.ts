import type { Page } from "@playwright/test";

/** src の画面を、記事と同じ cross-origin isolated な親の iframe に入れて開き、その iframe を返す。 */
export const openEmbeddedPage = async (page: Page, src: string) => {
  await page.route("**/embed-host.html", (route) =>
    route.fulfill({
      contentType: "text/html",
      headers: {
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Embedder-Policy": "require-corp",
      },
      body: `<!doctype html><html lang="ja"><title>記事</title><body style="margin:0"><main aria-label="記事"><h1 style="position:absolute;clip-path:inset(50%)">記事</h1><iframe allow="cross-origin-isolated" style="border:0;width:100vw;height:100vh;display:block" title="プレイグラウンド" src="${src}"></iframe></main></body></html>`,
    }),
  );
  await page.goto("/embed-host.html");
  return page.frameLocator("iframe");
};

/** SQL だけの画面を、記事と同じ cross-origin isolated な親の iframe に入れて開き、その iframe を返す。 */
export const openEmbeddedSql = (page: Page) => openEmbeddedPage(page, "/code/?runtimes=sql");

/** Node の画面を、記事の枠に入れて開き、その iframe を返す。 */
export const openEmbeddedNode = (page: Page) => openEmbeddedPage(page, "/code/");
