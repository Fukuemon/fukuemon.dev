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

/**
 * src の画面を、記事のサイトの origin の親に入れて開き、その iframe を返す。親は配信せず、ここで返す。
 * 親の `send` は、枠へメッセージを送る。
 */
export const openArticleFrame = async (page: Page, src: string) => {
  const article = "https://fukuemon.dev/embed-host.html";
  // constraint: Chromium は、公開の origin のページから localhost の枠を読むことを、許可が無いと止める
  await page
    .context()
    .grantPermissions(["local-network-access"], { origin: new URL(article).origin });
  await page.route(article, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="ja"><title>記事</title><body style="margin:0"><iframe allow="cross-origin-isolated" title="プレイグラウンド" src="${src}" style="border:0;display:block;width:100vw;height:100vh"></iframe></body></html>`,
      headers: {
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Embedder-Policy": "require-corp",
      },
    }),
  );
  await page.goto(article);
  const send = (data: unknown) =>
    page.evaluate((message) => {
      document.querySelector("iframe")?.contentWindow?.postMessage(message, "*");
    }, data);
  return { frame: page.frameLocator("iframe"), send };
};
