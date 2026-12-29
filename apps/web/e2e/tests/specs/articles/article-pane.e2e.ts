import { expect, test, type Page } from "@playwright/test";

import { check, step } from "@fukuemon/e2e/caption";
import { stubPlayground } from "../../fixtures/stub-playground";
import {
  articlePane,
  articleSplit,
  codeFrame,
  discardCancel,
  discardConfirm,
  discardDialog,
  mainIncludingHidden,
  playgroundEmbedFrame,
} from "../../selectors/article-body";

const ARTICLE = "/articles/article-elements/playground-node/";
const SERVER = "article-detail-playground-open-node-server";
const OAUTH = "article-detail-playground-open-oauth-code-flow";

const barPane = (page: Page, pane: "article" | "editor") =>
  page.getByTestId(`article-detail-bar-pane-${pane}`);

/** iframe の読み込みの先は src の属性でなく、読み込んだ文書の URL で確かめる */
const frameUrls = (page: Page) => () =>
  page
    .frames()
    .map((frame) => frame.url())
    .join(" ");

test.beforeEach(async ({ page }) => {
  await stubPlayground(page);
});

test.describe("記事の面（幅 390）", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("開く前も開いた後も、最初に開くファイルのコードが本文に出ること", async ({ page }) => {
    await page.goto(ARTICLE);
    const code = codeFrame(page, "node:http").first();
    await check(page, "ならば 本文にコードとファイル名が出る", async () => {
      await expect(code).toBeVisible();
      await expect(code).toContainText("index.js");
    });
    await page.getByTestId(SERVER).click();
    await check(page, "ならば 開いた後もコードが残る", async () => {
      await expect(playgroundEmbedFrame(page)).toBeVisible();
      await expect(code).toBeAttached();
    });
  });

  test("開く前は、面も iframe も無く、バーは記事を選んでいること", async ({ page }) => {
    await page.goto(ARTICLE);
    await check(page, "ならば バーだけが出る", async () => {
      await expect(barPane(page, "article")).toHaveAttribute("aria-pressed", "true");
      await expect(articlePane(page)).toBeHidden();
      await expect(playgroundEmbedFrame(page)).toHaveCount(0);
    });
  });

  test("バーで面を開いて記事へ戻ると、面を開いたボタンにフォーカスが戻ること", async ({ page }) => {
    await page.goto(ARTICLE);
    await step(page, "もし バーの「コード」を押す", async () => {
      await barPane(page, "editor").click();
    });
    await check(page, "ならば 面が開き、最初の教材を読み込む", async () => {
      await expect(playgroundEmbedFrame(page)).toBeVisible();
      await expect.poll(frameUrls(page)).toContain("node-server");
      await expect(barPane(page, "editor")).toHaveAttribute("aria-pressed", "true");
    });
    await step(page, "もし バーの「記事」を押す", async () => {
      await barPane(page, "article").click();
    });
    await check(page, "ならば 面が閉じ、フォーカスが戻る", async () => {
      await expect(articlePane(page)).toBeHidden();
      await expect(barPane(page, "editor")).toBeFocused();
    });
  });

  test("端末の「戻る」で、記事を離れずに面が閉じること", async ({ page }) => {
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(playgroundEmbedFrame(page)).toBeVisible();
    await page.goBack();
    await check(page, "ならば 記事のまま面が閉じる", async () => {
      await expect(articlePane(page)).toBeHidden();
      await expect(page).toHaveURL(ARTICLE);
    });
  });

  test("面を全面にすると、背後の本文が操作できなくなること", async ({ page }) => {
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await step(page, "もし 面の高さを変えるボタンを押す", async () => {
      await page.getByTestId("article-detail-sheet-height").click();
    });
    await check(page, "ならば 本文は inert になる", async () => {
      await expect(mainIncludingHidden(page)).toHaveAttribute("inert", "");
    });
    await step(page, "もし Escape を 2 回押す", async () => {
      await page.getByTestId("article-detail-sheet-height").press("Escape");
      await page.getByTestId("article-detail-sheet-height").press("Escape");
    });
    await check(page, "ならば 面が閉じ、本文を操作できる", async () => {
      await expect(articlePane(page)).toBeHidden();
      await expect(mainIncludingHidden(page)).not.toHaveAttribute("inert");
    });
  });

  test("iframe を作る前に読み進めると、バーはその節の教材を開くこと", async ({ page }) => {
    await page.goto(ARTICLE);
    await page.getByTestId(OAUTH).evaluate((el) => el.scrollIntoView({ block: "start" }));
    await step(page, "もし バーの「コード」を押す", async () => {
      await barPane(page, "editor").click();
    });
    await check(page, "ならば 読んでいる節の教材を読み込む", async () => {
      await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
    });
  });

  test("別の教材を開くと確認を出し、捨てる操作を選んだときだけ切り替えること", async ({ page }) => {
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect.poll(frameUrls(page)).toContain("node-server");
    await barPane(page, "article").click();

    await page.getByTestId(OAUTH).click();
    await step(page, "もし 確認を取り消す", async () => {
      await discardCancel(page).click();
    });
    await check(page, "ならば 教材は替わらない", async () => {
      await expect(discardDialog(page)).toBeHidden();
      await expect.poll(frameUrls(page)).not.toContain("oauth-code-flow");
    });

    await page.getByTestId(OAUTH).click();
    await step(page, "もし 捨てて切り替える", async () => {
      await discardConfirm(page).click();
    });
    await check(page, "ならば 選んだ教材を読み込む", async () => {
      await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
      await expect(playgroundEmbedFrame(page)).toHaveCount(1);
    });
  });
});

test.describe("記事の面（幅 1280）", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("本文の右に面が並び、矢印キーで幅を変えられること", async ({ page }) => {
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(playgroundEmbedFrame(page)).toBeVisible();
    const body = page.getByTestId("article-detail-body");
    await check(page, "ならば 本文は面の左に収まる", async () => {
      await expect
        .poll(async () => {
          const text = await body.boundingBox();
          const pane = await articlePane(page).boundingBox();
          return text !== null && pane !== null && text.x + text.width <= pane.x;
        })
        .toBe(true);
    });
    const width = async () => (await articlePane(page).boundingBox())?.width ?? 0;
    await expect.poll(width).toBe(666);
    await step(page, "もし 仕切りで左の矢印キーを押す", async () => {
      await articleSplit(page).press("ArrowLeft");
    });
    await check(page, "ならば 面が 40px 広がる", async () => {
      await expect.poll(width).toBe(706);
    });
  });

  test("バーを出さず、Escape で面を閉じると本文のボタンに戻ること", async ({ page }) => {
    await page.goto(ARTICLE);
    await expect(barPane(page, "editor")).toBeHidden();
    await page.getByTestId(SERVER).click();
    await expect(playgroundEmbedFrame(page)).toBeVisible();
    await articleSplit(page).press("Escape");
    await check(page, "ならば 面が閉じ、フォーカスが戻る", async () => {
      await expect(articlePane(page)).toBeHidden();
      await expect(page.getByTestId(SERVER)).toBeFocused();
    });
  });
});
