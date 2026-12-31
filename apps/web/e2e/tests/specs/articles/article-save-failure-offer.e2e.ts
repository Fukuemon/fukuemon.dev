import { expect, test, type Page } from "@playwright/test";

import { check, step } from "@fukuemon/e2e/caption";
import { present } from "../../fixtures/present";
import { stubConnectedPlayground } from "../../fixtures/stub-playground";
import { barPane, codeOpen, saveFailureBubble, sectionSwitch } from "../../selectors/article-body";

const ARTICLE = "/articles/article-elements/playground-node/";
const SERVER = "article-detail-playground-open-node-server";
const OAUTH = "article-detail-playground-open-oauth-code-flow";

const stubFrame = (page: Page) =>
  present(page.frames().find((candidate) => candidate.url().includes("play.fukuemon.dev")));

/** 接続したスタブの枠から、保存の状態を知らせる */
async function reportSave(page: Page, save: string, boot = "idle") {
  await stubFrame(page).evaluate(
    `window.stubSend({ type: "state", pane: "editor", save: "${save}", boot: "${boot}", running: false, canRun: true, project: new URLSearchParams(location.search).get("project") })`,
  );
}

async function openAndClose(page: Page) {
  await stubConnectedPlayground(page);
  await page.goto(ARTICLE);
  await page.getByTestId(SERVER).click();
  await expect(barPane(page, "terminal")).toBeVisible();
  await barPane(page, "article").click();
  await expect(codeOpen(page)).toBeVisible();
}

for (const width of [320, 390]) {
  test.describe(`節のコードへのボタンと保存の失敗（幅 ${width}）`, () => {
    test.use({ viewport: { width, height: 844 } });

    test("2 つと「コード」が重ならず、横にはみ出さず、失敗が消えると元の位置に戻ること", async ({
      page,
    }) => {
      await openAndClose(page);
      await reportSave(page, "saved", "ready");
      // constraint: 面の開閉の後の 2 フレームは節を判定しないので、待ってから送る
      await page.getByTestId(OAUTH).evaluate(async (button) => {
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        button.scrollIntoView({ block: "start" });
      });
      await expect(sectionSwitch(page)).toBeVisible();
      const before = present(await sectionSwitch(page).boundingBox());
      await step(page, "もし 枠が failed を知らせる", async () => {
        await reportSave(page, "failed", "ready");
      });
      await check(page, "ならば 3 つは重ならず、画面の中にある", async () => {
        await expect(saveFailureBubble(page)).toBeVisible();
        const boxes = [
          present(await saveFailureBubble(page).boundingBox()),
          present(await sectionSwitch(page).boundingBox()),
          present(await codeOpen(page).boundingBox()),
        ];
        for (const [index, a] of boxes.entries()) {
          expect(a.x).toBeGreaterThanOrEqual(0);
          expect(a.x + a.width).toBeLessThanOrEqual(width);
          for (const b of boxes.slice(index + 1)) {
            const overlap =
              a.x < b.x + b.width &&
              b.x < a.x + a.width &&
              a.y < b.y + b.height &&
              b.y < a.y + a.height;
            expect(overlap).toBe(false);
          }
        }
      });
      await reportSave(page, "saved", "ready");
      await check(page, "ならば ボタンは元の位置に戻る", async () => {
        await expect
          .poll(async () => present(await sectionSwitch(page).boundingBox()).y)
          .toBe(before.y);
      });
    });
  });
}
