import { expect, test } from "@playwright/test";

import { check, step } from "@fukuemon/e2e/caption";
import { connectRealPlayground } from "../../fixtures/real-playground";
import { frameRun, realFrame } from "../../selectors/real-frame";

const ARTICLE = "/articles/article-elements/playground-node/";
const SERVER = "article-detail-playground-open-node-server";

for (const viewport of [
  { width: 390, height: 664 },
  { width: 1280, height: 800 },
]) {
  test.describe(`面を開いた記事の「実行」（幅 ${viewport.width}）`, () => {
    test.use({ viewport });

    test("枠の中の「実行」が見えていて、primary で塗られていること", async ({ page, baseURL }) => {
      await connectRealPlayground(page, baseURL ?? "");
      await page.goto(`https://fukuemon.dev${ARTICLE}`);
      await step(page, "もし 「エディタで開く」を押す", async () => {
        await page.getByTestId(SERVER).click();
      });
      await check(page, "ならば 枠の「実行」が緑の塗りで見える", async () => {
        const run = frameRun(realFrame(page));
        await expect(run).toBeVisible();
        const primary = await run.evaluate((el) => {
          const probe = el.ownerDocument.createElement("span");
          probe.style.color = "var(--app-color-primary)";
          el.ownerDocument.body.append(probe);
          const computed = getComputedStyle(probe).color;
          probe.remove();
          return computed;
        });
        await expect(run).toHaveCSS("background-color", primary);
      });
    });
  });
}
