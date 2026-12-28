import type { Page } from "@playwright/test";

/** SQL だけの画面を、記事と同じ cross-origin isolated な親の iframe に入れて開き、その iframe を返す。 */
export const openEmbeddedSql = async (page: Page) => {
  await page.route("**/embed-host.html", (route) =>
    route.fulfill({
      contentType: "text/html",
      headers: {
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Embedder-Policy": "require-corp",
      },
      body: '<!doctype html><body style="margin:0"><iframe allow="cross-origin-isolated" style="border:0;width:100vw;height:100vh;display:block" src="/code/?runtimes=sql"></iframe></body>',
    }),
  );
  await page.goto("/embed-host.html");
  return page.frameLocator("iframe");
};
