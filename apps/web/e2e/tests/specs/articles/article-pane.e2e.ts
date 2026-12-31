import { expect, test, type Page } from "@playwright/test";

import { check, step } from "@fukuemon/e2e/caption";
import { stubPlayground, stubPlaygroundForm } from "../../fixtures/stub-playground";
import {
  articlePageBody,
  articlePane,
  articlePlaygroundRoot,
  articleSplit,
  barPane,
  codeFrame,
  codeOpen,
  discardCancel,
  discardConfirm,
  discardDialog,
  mainIncludingHidden,
  playgroundEmbedFrame,
  sheetGrab,
  sheetPane,
  stubFrameLink,
  stubFrameMemo,
} from "../../selectors/article-body";
import {
  siteHeader,
  siteHeaderOperations,
  siteHeaderThemeItem,
  siteHeaderThemeReady,
} from "../../selectors/site-header";
import { isRaisedAndStill } from "../../widgets/waits/raised-sheet";

const ARTICLE = "/articles/article-elements/playground-node/";
const SERVER = "article-detail-playground-open-node-server";
const OAUTH = "article-detail-playground-open-oauth-code-flow";

/** iframe の読み込みの先は src の属性でなく、読み込んだ文書の URL で確かめる */
const frameUrls = (page: Page) => () =>
  page
    .frames()
    .map((frame) => frame.url())
    .join(" ");

const scrollToRatio = (page: Page, ratio: number) =>
  page.evaluate((value) => {
    scrollTo({ top: document.documentElement.scrollHeight * value, behavior: "instant" });
    return scrollY;
  }, ratio);

const scrollTop = (page: Page) => page.evaluate(() => scrollY);

/** 履歴の移動と、移動で戻る位置の反映を待つ。移動が起きないときは、描画の回数で打ち切る */
const settle = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let frames = 30;
        addEventListener("popstate", () => (frames = Math.min(frames, 2)), { once: true });
        const tick = () => (frames-- > 0 ? requestAnimationFrame(tick) : resolve());
        requestAnimationFrame(tick);
      }),
  );

/** ページの中の見出しのリンクを押したときと同じ、同じページの中の移動を起こす */
const followHashLink = (page: Page) =>
  page.evaluate(() => {
    const link = document.createElement("a");
    link.href = "#heading-for-test";
    document.body.append(link);
    link.click();
    link.remove();
  });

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

  test("開く前は、面も iframe もバーも無く、「コード」のボタンだけが出ること", async ({ page }) => {
    await page.goto(ARTICLE);
    await check(page, "ならば 「コード」のボタンだけが出る", async () => {
      await expect(codeOpen(page)).toBeVisible();
      await expect(codeOpen(page)).toHaveAccessibleName("コード node-server");
      await expect(barPane(page, "article")).toBeHidden();
      await expect(barPane(page, "editor")).toBeHidden();
      await expect(articlePane(page)).toBeHidden();
      await expect(playgroundEmbedFrame(page)).toHaveCount(0);
    });
  });

  test("「コード」で面を開いて記事へ戻ると、「コード」にフォーカスが戻ること", async ({ page }) => {
    await page.goto(ARTICLE);
    await step(page, "もし 「コード」を押す", async () => {
      await codeOpen(page).click();
    });
    await check(page, "ならば 面が開き、最初の教材を読み込む", async () => {
      await expect(playgroundEmbedFrame(page)).toBeVisible();
      await expect.poll(frameUrls(page)).toContain("node-server");
      await expect(barPane(page, "editor")).toHaveAttribute("aria-pressed", "true");
      await expect(codeOpen(page)).toBeHidden();
    });
    await step(page, "もし バーの「記事」を押す", async () => {
      await barPane(page, "article").click();
    });
    await check(page, "ならば 面が閉じ、フォーカスが戻る", async () => {
      await expect(articlePane(page)).toBeHidden();
      await expect(barPane(page, "article")).toBeHidden();
      await expect(codeOpen(page)).toBeFocused();
    });
  });

  test("キーボードで「コード」を押し、Esc で閉じると、「コード」にフォーカスが戻ること", async ({
    page,
  }) => {
    await page.goto(ARTICLE);
    await codeOpen(page).press("Enter");
    await expect(sheetPane(page)).toHaveAttribute("data-at", "half");
    await sheetGrab(page).press("Escape");
    await check(page, "ならば 「コード」に戻る", async () => {
      await expect(articlePane(page)).toBeHidden();
      await expect(codeOpen(page)).toBeFocused();
    });
  });

  test("バーのペインのボタンから Esc で閉じても、「コード」にフォーカスが戻ること", async ({
    page,
  }) => {
    await page.goto(ARTICLE);
    await codeOpen(page).click();
    await barPane(page, "editor").focus();
    await barPane(page, "editor").press("Escape");
    await check(page, "ならば 「コード」に戻る", async () => {
      await expect(articlePane(page)).toBeHidden();
      await expect(codeOpen(page)).toBeFocused();
    });
  });

  test("端末の「戻る」で、記事を離れずに面が閉じること", async ({ page }) => {
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(playgroundEmbedFrame(page)).toBeVisible();
    await page.goBack();
    await check(page, "ならば 記事のまま面が閉じる", async () => {
      await expect(articlePane(page)).toBeHidden();
      await expect(codeOpen(page)).toBeVisible();
      await expect(barPane(page, "article")).toBeHidden();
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

  test("iframe を作る前に読み進めると、「コード」はその節の教材を開くこと", async ({ page }) => {
    await page.goto(ARTICLE);
    await page.getByTestId(OAUTH).evaluate((el) => el.scrollIntoView({ block: "start" }));
    await expect(codeOpen(page)).toHaveAccessibleName("コード oauth-code-flow");
    await step(page, "もし 「コード」を押す", async () => {
      await codeOpen(page).click();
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
    await step(page, "もし 破棄して切り替える", async () => {
      await discardConfirm(page).click();
    });
    await check(page, "ならば 選んだ教材を読み込む", async () => {
      await expect.poll(frameUrls(page)).toContain("oauth-code-flow");
      await expect(playgroundEmbedFrame(page)).toHaveCount(1);
    });
  });
});

/** 面の上端の位置。面が下に隠れた分は含めない */
const paneTop = async (page: Page) => (await sheetPane(page).boundingBox())?.y ?? Number.NaN;

/** 取っ手を押して上下に引いて離す */
async function dragGrab(page: Page, dy: number) {
  const box = await sheetGrab(page).boundingBox();
  if (!box) throw new Error("取っ手が出ていない");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + dy, { steps: 5 });
  await page.mouse.up();
}

test.describe("半分の面（390×664）", () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test.beforeEach(async ({ page }) => {
    await page.goto(ARTICLE);
    await codeOpen(page).click();
    await expect.poll(() => paneTop(page)).toBeCloseTo(664 - 432, 0);
  });

  test("面の高さは画面の約 65% で、取っ手は面の上端をまたいで 88×44px であること", async ({
    page,
  }) => {
    const top = await paneTop(page);
    const grab = await sheetGrab(page).boundingBox();
    expect(grab?.width).toBeCloseTo(88, 0);
    expect(grab?.height).toBeCloseTo(44, 0);
    expect((grab?.y ?? 0) - top).toBeCloseTo(-32, 0);
    expect((grab?.x ?? 0) + (grab?.width ?? 0) / 2).toBeCloseTo(195, 0);
    // constraint: 枠は面の上端から始まるので、取っ手の段が残っていないことを枠の上端で確かめる
    expect((await playgroundEmbedFrame(page).boundingBox())?.y).toBeCloseTo(top, 0);
  });

  test("取っ手を引くと、閉じた状態、半分、全面のどれかで止まること", async ({ page }) => {
    await dragGrab(page, -150);
    await expect.poll(() => paneTop(page)).toBeCloseTo(14, 0);
    const grab = await sheetGrab(page).boundingBox();
    expect(grab?.y).toBeGreaterThanOrEqual(0);
    await dragGrab(page, 150);
    await expect.poll(() => paneTop(page)).toBeCloseTo(664 - 432, 0);
    await dragGrab(page, 380);
    await expect(sheetPane(page)).toHaveAttribute("data-at", "closed");
    await expect(sheetPane(page)).toBeHidden();
  });

  test("取っ手にフォーカスして Enter を押すと、半分と全面が入れ替わること", async ({ page }) => {
    await sheetGrab(page).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => paneTop(page)).toBeCloseTo(14, 0);
    await page.keyboard.press("Enter");
    await expect.poll(() => paneTop(page)).toBeCloseTo(664 - 432, 0);
  });
});

test.describe("記事の面の履歴と読んでいた位置（幅 390）", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("本文を送ってから「記事」で閉じても、読んでいた位置が変わらないこと", async ({ page }) => {
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(playgroundEmbedFrame(page)).toBeVisible();
    const position = await scrollToRatio(page, 0.6);
    const moved = settle(page);
    await barPane(page, "article").click();
    await moved;
    await check(page, "ならば 面が閉じ、位置は変わらない", async () => {
      await expect(articlePane(page)).toBeHidden();
      expect(await scrollTop(page)).toBe(position);
    });
  });

  test("本文を送ってから「戻る」で閉じても、読んでいた位置が変わらないこと", async ({ page }) => {
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(playgroundEmbedFrame(page)).toBeVisible();
    const position = await scrollToRatio(page, 0.6);
    const moved = settle(page);
    await page.goBack();
    await moved;
    await check(page, "ならば 面が閉じ、位置は変わらない", async () => {
      await expect(articlePane(page)).toBeHidden();
      expect(await scrollTop(page)).toBe(position);
    });
  });

  test("戻る、進む、本文を送る、開く、戻るの順でも、読んでいた位置が跳ばないこと", async ({
    page,
  }) => {
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(playgroundEmbedFrame(page)).toBeVisible();
    await page.goBack();
    await expect(articlePane(page)).toBeHidden();
    await page.goForward();
    await scrollToRatio(page, 0.4);
    await codeOpen(page).click();
    const position = await scrollToRatio(page, 0.6);
    const moved = settle(page);
    await page.goBack();
    await moved;
    await check(page, "ならば 面が閉じ、位置は変わらない", async () => {
      await expect(articlePane(page)).toBeHidden();
      expect(await scrollTop(page)).toBe(position);
    });
  });

  test("「戻る」で閉じた後に読み込み直すと、読んでいた位置が復元されること", async ({ page }) => {
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(playgroundEmbedFrame(page)).toBeVisible();
    await page.goBack();
    await expect(articlePane(page)).toBeHidden();
    const position = await scrollToRatio(page, 0.6);
    await page.reload();
    await check(page, "ならば 位置が復元される", async () => {
      await expect.poll(() => scrollTop(page)).toBe(position);
    });
  });

  test("「戻る」で閉じた後にほかのページへ移って戻ると、読んでいた位置が復元されること", async ({
    page,
  }) => {
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(playgroundEmbedFrame(page)).toBeVisible();
    await page.goBack();
    await expect(articlePane(page)).toBeHidden();
    const position = await scrollToRatio(page, 0.6);
    await page.goto("/articles/");
    await page.goBack();
    await check(page, "ならば 位置が復元される", async () => {
      await expect.poll(() => scrollTop(page)).toBe(position);
    });
  });

  test("面を開いたまま読み込み直しても、開き直して「戻る」で記事に残ること", async ({ page }) => {
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(playgroundEmbedFrame(page)).toBeVisible();
    await page.reload();
    const length = await page.evaluate(() => history.length);
    await page.getByTestId(SERVER).click();
    await expect(playgroundEmbedFrame(page)).toBeVisible();
    await check(page, "ならば 履歴は増えない", async () => {
      expect(await page.evaluate(() => history.length)).toBe(length);
    });
    await page.goBack();
    await check(page, "ならば 記事のまま面が閉じる", async () => {
      await expect(articlePane(page)).toBeHidden();
      await expect(page).toHaveURL(ARTICLE);
    });
  });

  test("ページの中の見出しのリンクを 2 回押しても、面が閉じないこと", async ({ page }) => {
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(playgroundEmbedFrame(page)).toBeVisible();
    for (let count = 0; count < 2; count += 1) {
      const moved = settle(page);
      await followHashLink(page);
      await moved;
    }
    await check(page, "ならば 面は開いたまま", async () => {
      await expect(barPane(page, "editor")).toHaveAttribute("aria-pressed", "true");
      await expect(articlePane(page)).toBeVisible();
    });
  });

  test("枠の中でページを移動した後に閉じて開き直しても、枠のページと入力が残ること", async ({
    page,
  }) => {
    await stubPlaygroundForm(page);
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    // constraint: 面が動いている間に枠の中を押すと、クリックがリンクから外れることがある
    await expect.poll(() => isRaisedAndStill(sheetPane(page))).toBe(true);
    await stubFrameLink(page).click();
    await expect.poll(frameUrls(page)).toContain("/next");
    await stubFrameMemo(page).fill("書きかけ");
    const moved = settle(page);
    await barPane(page, "article").click();
    await moved;
    await codeOpen(page).click();
    await check(page, "ならば 枠のページと入力が残る", async () => {
      await expect(stubFrameMemo(page)).toHaveValue("書きかけ");
      await expect.poll(frameUrls(page)).toContain("/next");
    });
  });

  test("ピンチで拡大しても、画面のキーボードが出たとみなさないこと", async ({ page }) => {
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(playgroundEmbedFrame(page)).toBeFocused();
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setPageScaleFactor", { pageScaleFactor: 2 });
    await expect.poll(() => page.evaluate(() => visualViewport?.scale)).toBe(2);
    await settle(page);
    await check(page, "ならば バーは隠れない", async () => {
      await expect(articlePlaygroundRoot(page)).not.toHaveAttribute("data-typing");
    });
  });
});

test.describe("記事の面とヘッダー", () => {
  for (const [viewport, columnMin] of [
    [768, 360],
    [860, 360],
    [1280, 440],
  ] as const) {
    test(`幅 ${viewport} で面を開いても、ヘッダーの操作が隠れず、本文の幅を保つこと`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewport, height: 800 });
      await page.goto(ARTICLE);
      await page.getByTestId(SERVER).click();
      await expect(playgroundEmbedFrame(page)).toBeVisible();
      if (viewport === 1280) {
        for (let count = 0; count < 10; count += 1) await articleSplit(page).press("ArrowLeft");
      }
      await check(page, "ならば 全ての操作が面の左にあり、本文の幅は下限以上", async () => {
        const pane = await articlePane(page).boundingBox();
        const header = await siteHeader(page).boundingBox();
        if (!pane || !header) throw new Error("面かヘッダーが無い");
        expect(header.width).toBeGreaterThanOrEqual(columnMin);
        for (const operation of await siteHeaderOperations(page).all()) {
          const box = await operation.boundingBox();
          if (!box) continue;
          expect(box.x + box.width).toBeLessThanOrEqual(pane.x);
          expect(box.x).toBeGreaterThanOrEqual(header.x);
        }
      });
    });
  }

  test("ヘッダーの幅が 336px でも、全ての操作と明るさのメニューが面に隠れないこと", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 768, height: 800 });
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(playgroundEmbedFrame(page)).toBeVisible();
    // constraint: 768px の画面でヘッダーが 336px になるのは、面が 408px のとき
    await page.evaluate(() =>
      document.documentElement.style.setProperty("--article-pane-width", "408px"),
    );
    await siteHeaderThemeReady(page).click();
    await check(page, "ならば ヘッダーの中に収まる", async () => {
      const header = await siteHeader(page).boundingBox();
      if (!header) throw new Error("ヘッダーが無い");
      expect(header.width).toBe(336);
      for (const operation of [
        ...(await siteHeaderOperations(page).all()),
        siteHeaderThemeItem(page, "auto"),
      ]) {
        const box = await operation.boundingBox();
        if (!box) continue;
        expect(box.x).toBeGreaterThanOrEqual(header.x);
        expect(box.x + box.width).toBeLessThanOrEqual(header.x + header.width);
      }
    });
  });

  test("仕切りを広げてから画面を縮めても、右の矢印のキー 1 回で幅が変わること", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(ARTICLE);
    await page.getByTestId(SERVER).click();
    await expect(playgroundEmbedFrame(page)).toBeVisible();
    for (let count = 0; count < 10; count += 1) await articleSplit(page).press("ArrowLeft");
    const width = async () => (await articlePane(page).boundingBox())?.width ?? 0;
    await page.setViewportSize({ width: 900, height: 800 });
    await expect.poll(width).toBe(436);
    await articleSplit(page).press("ArrowRight");
    await check(page, "ならば 面が下限まで狭まる", async () => {
      await expect.poll(width).toBe(420);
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

test.describe("スクリプトが動く前の記事", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("末尾に、面とバーの分の余白を先に取ること", async ({ page }) => {
    await page.route("**/*.js", (route) => route.abort());
    await page.goto(ARTICLE);
    await check(page, "ならば 面の要素は隠れたまま、末尾に 96px の余白がある", async () => {
      await expect(articlePlaygroundRoot(page)).toBeHidden();
      await expect(articlePageBody(page)).toHaveCSS("padding-bottom", "96px");
    });
  });
});
