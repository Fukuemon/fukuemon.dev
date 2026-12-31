import { expect, test, type Locator, type Page } from "@playwright/test";

import { check, step } from "@fukuemon/e2e/caption";
import { present } from "../../fixtures/present";
import { stubConnectedPlayground } from "../../fixtures/stub-playground";
import {
  articlePane,
  barPane,
  barSaveStatus,
  codeOpen,
  frameDismiss,
  saveFailureAlert,
  saveFailureBubble,
} from "../../selectors/article-body";

const ARTICLE = "/articles/article-elements/playground-node/";
const SERVER = "article-detail-playground-open-node-server";

const FAILED = "保存できませんでした。「コード」を押して確認してください。";
const OVER_LIMIT = "保存していません。「コード」を押して確認してください。";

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

/** `::after` の赤い点の色。点が無いときは undefined */
const dotColor = (button: Locator) =>
  button.evaluate((element) => {
    const dot = getComputedStyle(element, "::after");
    return dot.content === "none" ? undefined : dot.backgroundColor;
  });

test.describe("面を閉じたままの保存の失敗（幅 390）", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const [save, message] of [
    ["failed", FAILED],
    ["over-limit", OVER_LIMIT],
  ] as const) {
    test(`${save} の場合、「コード」の上に文と赤い点が出て、読み上げの領域に同じ文が入ること`, async ({
      page,
    }) => {
      await openAndClose(page);
      await check(page, "ならば 失敗の前は文も点も無い", async () => {
        await expect(saveFailureBubble(page)).toBeHidden();
        await expect(saveFailureAlert(page)).toBeEmpty();
        expect(await dotColor(codeOpen(page))).toBeUndefined();
      });
      await step(page, `もし 枠が ${save} を知らせる`, async () => {
        await reportSave(page, save);
      });
      await check(page, "ならば 文と点が出る", async () => {
        await expect(saveFailureBubble(page)).toHaveText(message);
        await expect(saveFailureAlert(page)).toHaveText(message);
        expect(await dotColor(codeOpen(page))).toBeDefined();
      });
      await step(page, "もし 枠が saved に戻る", async () => {
        await reportSave(page, "saved");
      });
      await check(page, "ならば 消える", async () => {
        await expect(saveFailureBubble(page)).toBeHidden();
        await expect(saveFailureAlert(page)).toBeEmpty();
        expect(await dotColor(codeOpen(page))).toBeUndefined();
      });
    });
  }

  test("面を開くと消え、開いている間は出ないこと", async ({ page }) => {
    await openAndClose(page);
    await reportSave(page, "failed");
    await expect(saveFailureBubble(page)).toBeVisible();
    await step(page, "もし 「コード」を押して面を開く", async () => {
      await codeOpen(page).click();
    });
    await check(page, "ならば 消える", async () => {
      await expect(saveFailureBubble(page)).toBeHidden();
      await expect(saveFailureAlert(page)).toBeEmpty();
    });
  });

  test("unavailable の場合は出ないこと", async ({ page }) => {
    await openAndClose(page);
    await reportSave(page, "failed");
    await expect(saveFailureBubble(page)).toBeVisible();
    await reportSave(page, "unavailable");
    await expect(saveFailureBubble(page)).toBeHidden();
    await expect(saveFailureAlert(page)).toBeEmpty();
  });
});

test.describe("面を閉じたままの保存の失敗（幅 1024）", () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test("幅 48rem 以上では出ないこと", async ({ page }) => {
    await stubConnectedPlayground(page, { placesClose: true });
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(frameDismiss(page)).toBeVisible();
    await frameDismiss(page).press("Enter");
    await expect(articlePane(page)).toBeHidden();
    await reportSave(page, "failed");
    // constraint: 知らせは非同期に届き、読み上げの領域は始めから空なので、「保存」の説明で届いたことを待つ
    await expect(barSaveStatus(page)).toHaveText("保存できませんでした");
    // constraint: 吹き出しは幅 48rem 以上で表示されないので、読み上げの領域が空であることで確かめる
    await expect(saveFailureAlert(page)).toBeEmpty();
  });
});
