import { expect, test, type Page } from "@playwright/test";

import { check } from "@fukuemon/e2e/caption";

const PATH = "/articles/article-elements/playground-node/";
const BIZ_FACE = /@font-face\s*\{[^}]*BIZ UDGothic/;

const stylesheetHrefs = (html: string): string[] =>
  [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map(([, href = ""]) => href);

/** 読み込みが終わった BIZ UDGothic の分割の数 */
const loadedBizFaces = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      [...document.fonts].filter(
        (face) => face.family.includes("BIZ UDGothic") && face.status === "loaded",
      ).length,
  );

test.describe("コードの和文の書体", () => {
  test("描画を止める CSS は BIZ UDGothic の @font-face を持たず、後から読む CSS と noscript が持つこと", async ({
    request,
  }) => {
    const html = await (await request.get(PATH)).text();
    const noscript = [...html.matchAll(/<noscript>([\s\S]*?)<\/noscript>/g)]
      .map(([, inner = ""]) => inner)
      .join("");
    const deferred = stylesheetHrefs(noscript);
    const blocking = stylesheetHrefs(html.replace(/<noscript>[\s\S]*?<\/noscript>/g, ""));
    const cssOf = async (href: string) => (await request.get(href)).text();

    expect(deferred).toHaveLength(1);
    expect(blocking.length).toBeGreaterThan(0);
    for (const href of blocking) expect(await cssOf(href)).not.toMatch(BIZ_FACE);
    for (const href of deferred) expect(await cssOf(href)).toMatch(BIZ_FACE);
    expect(html).toContain(`l.href="${deferred[0]}"`);
  });

  test("読み込みの後に、コードの和文を BIZ UDGothic で描くこと", async ({ page }) => {
    await page.goto(PATH);
    await check(page, "ならば BIZ UDGothic の分割が読み込まれる", async () => {
      await expect.poll(() => loadedBizFaces(page)).toBeGreaterThan(0);
    });
  });
});

test.describe("JavaScript が無効のときのコードの和文の書体", () => {
  test.use({ javaScriptEnabled: false });

  test("noscript の CSS で、コードの和文を BIZ UDGothic で描くこと", async ({ page }) => {
    await page.goto(PATH);
    await check(page, "ならば BIZ UDGothic の分割が読み込まれる", async () => {
      await expect.poll(() => loadedBizFaces(page)).toBeGreaterThan(0);
    });
  });
});
