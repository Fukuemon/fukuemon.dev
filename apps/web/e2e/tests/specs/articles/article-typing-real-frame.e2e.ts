import { expect, test, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

import { check, step } from "@fukuemon/e2e/caption";
import {
  closeKeyboard,
  expectLineInView,
  holdKeyboard,
  installKeyboardHold,
  openKeyboard,
} from "../../../../../playground/e2e/tests/fixtures/keyboard";
import { editorContent, sqlContent } from "../../../../../playground/e2e/tests/selectors/code-page";
import { delayFrameMessage, releaseFrameMessages } from "../../fixtures/delay-response";
import { connectRealPlayground, firstEmbedAsSql } from "../../fixtures/real-playground";
import {
  articlePlaygroundRoot,
  barPane,
  mainIncludingHidden,
  sheetGrab,
  sheetPane,
} from "../../selectors/article-body";
import {
  frameActiveLine,
  frameBody,
  frameCodeScroller,
  frameFileTabs,
  framePaneTab,
  framePaneTabs,
  frameSqlActiveLine,
  frameSqlScroller,
  frameSqlFileTab,
  frameSqlInput,
  frameSave,
  frameStatusBar,
  frameToast,
  frameToolbar,
  realFrame,
  realFrameElement,
} from "../../selectors/real-frame";
import { isRaisedAndStill } from "../../widgets/waits/raised-sheet";

const ARTICLE = "/articles/article-elements/playground-node/";
const SERVER = "article-detail-playground-open-node-server";
/** 足す行の数。低くした枠に収まらない長さにする */
const ADDED_LINES = 30;
/** 面が、下から引き上がる面でなく右の列になる幅の下限（48rem） */
const COLUMN_WIDTH = 768;

const boxOf = async (target: Locator) => {
  const box = await target.boundingBox();
  if (!box) throw new Error("要素が出ていない");
  return box;
};

/** 下から引き上がる面が止まるまで待つ。右の列になる幅では待たない */
async function waitForRaisedSheet(page: Page) {
  // constraint: 右の列は下端が画面の下端にそろわないので、isRaisedAndStill が true にならない
  if ((page.viewportSize()?.width ?? 0) >= COLUMN_WIDTH) return;
  // constraint: 面が動いている間に枠の中を押すと、クリックが外れることがある
  await expect.poll(() => isRaisedAndStill(sheetPane(page))).toBe(true);
}

async function openCode(
  page: Page,
  baseURL: string,
  { article, server }: { article: string; server: string } = { article: ARTICLE, server: SERVER },
) {
  await connectRealPlayground(page, baseURL);
  await page.goto(`https://fukuemon.dev${article}`);
  await page.getByTestId(server).focus();
  await page.keyboard.press("Enter");
  await expect(editorContent(realFrame(page))).toBeVisible();
  await waitForRaisedSheet(page);
}

/** コードを押して末尾に行を足し、カーソルを末尾に置く */
async function typeAtEnd(page: Page) {
  await editorContent(realFrame(page)).click();
  await page.keyboard.press("ControlOrMeta+End");
  for (let line = 0; line < ADDED_LINES; line += 1) await page.keyboard.press("Enter");
}

/** カーソルの行が、エディタと、キーボードを除いて見えている領域に収まる */
async function expectCursorVisible(page: Page, keyboard: number, offsetTop = 0) {
  const frame = realFrame(page);
  const bottom = offsetTop + (page.viewportSize()?.height ?? 0) - keyboard;
  await expectLineInView(frameActiveLine(frame), frameCodeScroller(frame), {
    top: offsetTop,
    bottom,
  });
}

/** 上端がずれても広がったままで、先頭と末尾の行の両方が見えている領域に収まる */
async function expectVisibleAtOffset(page: Page, keyboard: number, offsetTop: number) {
  await openKeyboard(page, keyboard, { offsetTop });
  await expect(articlePlaygroundRoot(page)).toHaveAttribute("data-expanded");
  await expectCursorVisible(page, keyboard, offsetTop);
  await page.keyboard.press("ControlOrMeta+Home");
  await expectCursorVisible(page, keyboard, offsetTop);
}

/** 本文が操作できないか。本文かその祖先に inert が付いている */
const mainInert = (page: Page) =>
  mainIncludingHidden(page).evaluate((element) => element.closest("[inert]") !== null);

/** 広げた面が本文を覆うダイアログになり、axe の違反が無く、キーボードを閉じると戻る */
async function expectModalWhileTyping(page: Page, keyboard: number) {
  await typeAtEnd(page);
  await openKeyboard(page, keyboard);
  await expect(sheetPane(page)).toHaveAttribute("role", "dialog");
  await expect(sheetPane(page)).toHaveAttribute("aria-modal", "true");
  expect(await mainInert(page)).toBe(true);
  await expect(async () => {
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((violation) => violation.id)).toEqual([]);
  }).toPass();
  await closeKeyboard(page);
  await expect(sheetPane(page)).toHaveAttribute("role", "complementary");
  await expect(sheetPane(page)).not.toHaveAttribute("aria-modal");
  expect(await mainInert(page)).toBe(false);
}

test.describe("入力中の記事の面（390×664）", () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test("面が広がって教材名の帯が隠れ、閉じると半分に戻ること", async ({ page, baseURL }) => {
    const frame = realFrame(page);
    await openCode(page, baseURL ?? "");
    await expect(frameToolbar(frame)).toBeVisible();
    await step(page, "もし 半分の面でコードを押して行を足し、キーボードが出る", async () => {
      await typeAtEnd(page);
      await openKeyboard(page, 400);
    });
    await check(page, "ならば 面が広がり、帯と取っ手が隠れ、タブとカーソルの行は残る", async () => {
      await expect(articlePlaygroundRoot(page)).toHaveAttribute("data-expanded");
      await expect(frameToolbar(frame)).toBeHidden();
      await expect(sheetGrab(page)).toBeHidden();
      await expect(frameFileTabs(frame)).toBeVisible();
      await expect(async () => {
        expect((await boxOf(sheetPane(page))).y).toBeCloseTo(6, 0);
      }).toPass();
      await expectCursorVisible(page, 400);
    });
    await step(page, "もし 保存する", async () => {
      await page.keyboard.press("ControlOrMeta+s");
    });
    await check(page, "ならば Toast はカーソルの行に重ならない", async () => {
      await expect(frameSave(frame)).toHaveAccessibleDescription("保存済み");
      await expect(async () => {
        const toast = await boxOf(frameToast(frame).first());
        const line = await boxOf(frameActiveLine(frame));
        expect(toast.y + toast.height <= line.y || toast.y >= line.y + line.height).toBe(true);
      }).toPass();
    });
    await step(page, "もし キーボードを閉じる", async () => {
      await closeKeyboard(page);
    });
    await check(page, "ならば 面が半分に戻り、帯が出る", async () => {
      await expect(sheetPane(page)).toHaveAttribute("data-at", "half");
      await expect(sheetGrab(page)).toBeVisible();
      await expect(frameToolbar(frame)).toBeVisible();
    });
  });

  test("記事と接続できない枠でも面が広がり、教材名の帯は残ること", async ({ page, baseURL }) => {
    await delayFrameMessage(page, {
      origin: "https://play.fukuemon.dev",
      type: "connect",
      ms: 600_000,
    });
    await openCode(page, baseURL ?? "");
    await editorContent(realFrame(page)).click();
    await openKeyboard(page, 300);
    await expect(async () => {
      expect((await boxOf(sheetPane(page))).y).toBeCloseTo(6, 0);
    }).toPass();
    await expect(frameToolbar(realFrame(page))).toBeVisible();
  });

  for (const offsetTop of [100, 250]) {
    test(`上端が ${offsetTop}px ずれても広がり、先頭と末尾の行が見えること`, async ({
      page,
      baseURL,
    }) => {
      await openCode(page, baseURL ?? "");
      await typeAtEnd(page);
      await expectVisibleAtOffset(page, 300, offsetTop);
      await expect(async () => {
        expect((await boxOf(sheetPane(page))).y).toBeCloseTo(offsetTop + 6, 0);
      }).toPass();
    });
  }

  test("入力中の面は背後を inert にしたダイアログになり、閉じると戻ること", async ({
    page,
    baseURL,
  }) => {
    await openCode(page, baseURL ?? "");
    await expectModalWhileTyping(page, 300);
  });

  test("入力中に「戻る」で面を閉じると、本文が操作でき、開いたボタンに戻ること", async ({
    page,
    baseURL,
  }) => {
    await openCode(page, baseURL ?? "");
    await typeAtEnd(page);
    await openKeyboard(page, 300);
    await expect(sheetPane(page)).toHaveAttribute("role", "dialog");
    await page.goBack();
    await expect(sheetPane(page)).toHaveAttribute("data-at", "closed");
    await expect(page.getByTestId(SERVER)).toBeFocused();
    expect(await mainInert(page)).toBe(false);
  });

  test("取っ手で全面を選んでから入力すると、閉じた後に全面に戻ること", async ({
    page,
    baseURL,
  }) => {
    await openCode(page, baseURL ?? "");
    await sheetGrab(page).click();
    await expect(sheetPane(page)).toHaveAttribute("data-at", "full");
    await waitForRaisedSheet(page);
    await typeAtEnd(page);
    await openKeyboard(page, 300);
    await expect(articlePlaygroundRoot(page)).toHaveAttribute("data-expanded");
    await closeKeyboard(page);
    await expect(sheetPane(page)).toHaveAttribute("data-at", "full");
    expect(await mainInert(page)).toBe(true);
  });

  test("入力中に拡大しても広がったままで位置が変わらず、拡大したまま閉じると戻ること", async ({
    page,
    baseURL,
  }) => {
    await openCode(page, baseURL ?? "");
    await typeAtEnd(page);
    await openKeyboard(page, 300);
    await expect(async () => {
      expect((await boxOf(sheetPane(page))).y).toBeCloseTo(6, 0);
    }).toPass();
    const before = await boxOf(sheetPane(page));
    await openKeyboard(page, 300, { scale: 2, offsetTop: 80 });
    await expect(articlePlaygroundRoot(page)).toHaveAttribute("data-expanded");
    await expect(frameToolbar(realFrame(page))).toBeHidden();
    expect(await boxOf(sheetPane(page))).toStrictEqual(before);
    await openKeyboard(page, 300);
    await expect(articlePlaygroundRoot(page)).toHaveAttribute("data-expanded");
    await openKeyboard(page, 0, { scale: 2 });
    await expect(articlePlaygroundRoot(page)).not.toHaveAttribute("data-expanded");
    await expect(sheetPane(page)).toHaveAttribute("data-at", "half");
    await expect(frameToolbar(realFrame(page))).toBeVisible();
  });

  test("入力していないときの拡大では、面を広げないこと", async ({ page, baseURL }) => {
    await openCode(page, baseURL ?? "");
    await openKeyboard(page, 0, { scale: 2 });
    await editorContent(realFrame(page)).click();
    await openKeyboard(page, 300, { scale: 2 });
    await expect(articlePlaygroundRoot(page)).not.toHaveAttribute("data-typing");
    await expect(frameToolbar(realFrame(page))).toBeVisible();
  });

  test("拡大している間は、コードを押しても面を広げないこと", async ({ page, baseURL }) => {
    await openCode(page, baseURL ?? "");
    await expect(sheetPane(page)).toHaveAttribute("data-at", "half");
    // constraint: 接続の前に押すと、枠は expand を送らない
    await expect(barPane(page, "terminal")).toBeVisible();
    await openKeyboard(page, 0, { scale: 2 });
    const before = await boxOf(sheetPane(page));
    await page.evaluate(() => {
      window.addEventListener("message", (event: MessageEvent<{ type?: unknown }>) => {
        if (event.data?.type === "expand") document.body.dataset["expandReceived"] = "";
      });
    });
    await editorContent(realFrame(page)).click();
    // constraint: 枠の expand が届く前に測ると、面が広がる不具合があっても通る
    await expect.poll(() => page.evaluate(() => document.body.dataset["expandReceived"])).toBe("");
    await expect(sheetPane(page)).toHaveAttribute("data-at", "half");
    expect((await boxOf(sheetPane(page))).height).toBeCloseTo(before.height, 0);
    await closeKeyboard(page);
    await editorContent(realFrame(page)).click();
    await expect(sheetPane(page)).toHaveAttribute("data-at", "full");
  });

  test("visualViewport の知らせが無くても、window の resize で判定し直すこと", async ({
    page,
    baseURL,
  }) => {
    await openCode(page, baseURL ?? "");
    await typeAtEnd(page);
    await openKeyboard(page, 300);
    await expect(articlePlaygroundRoot(page)).toHaveAttribute("data-expanded");
    await page.evaluate(() => {
      const viewport = window.visualViewport;
      if (!viewport) throw new Error("visualViewport が無い");
      Reflect.deleteProperty(viewport, "height");
      window.dispatchEvent(new Event("resize"));
    });
    await expect(articlePlaygroundRoot(page)).not.toHaveAttribute("data-expanded");
  });

  test("接続の前に入力を始めても、接続した後に帯が隠れること", async ({ page, baseURL }) => {
    await delayFrameMessage(page, {
      origin: "https://play.fukuemon.dev",
      type: "connect",
      ms: "manual",
    });
    await openCode(page, baseURL ?? "");
    await editorContent(realFrame(page)).click();
    await openKeyboard(page, 300);
    await expect(articlePlaygroundRoot(page)).toHaveAttribute("data-typing");
    await expect(frameToolbar(realFrame(page))).toBeVisible();
    await releaseFrameMessages(frameToolbar(realFrame(page)));
    await expect(frameToolbar(realFrame(page))).toBeHidden();
  });

  test("入力中に幅の境をまたいで回しても、帯の状態が合うこと", async ({ page, baseURL }) => {
    const frame = realFrame(page);
    await openCode(page, baseURL ?? "");
    await typeAtEnd(page);
    await openKeyboard(page, 170);
    await expect(frameToolbar(frame)).toBeHidden();
    await expect(frameFileTabs(frame)).toBeVisible();
    await page.setViewportSize({ width: 844, height: 340 });
    await expect(frameToolbar(frame)).toBeHidden();
    await expect(frameFileTabs(frame)).toBeHidden();
    await page.setViewportSize({ width: 390, height: 664 });
    await expect(frameToolbar(frame)).toBeHidden();
    await expect(frameFileTabs(frame)).toBeVisible();
    await closeKeyboard(page);
    await expect(frameToolbar(frame)).toBeVisible();
  });
});

test.describe("入力中の、左右に並ぶ低い記事（844×340）", () => {
  test.use({ viewport: { width: 844, height: 340 } });

  test("面が幅いっぱいに広がり、帯、行、タブが隠れ、閉じると戻ること", async ({
    page,
    baseURL,
  }) => {
    const frame = realFrame(page);
    await openCode(page, baseURL ?? "");
    const side = await boxOf(realFrameElement(page));
    await expect(frameStatusBar(frame)).toBeVisible();
    await expect(frameFileTabs(frame)).toBeVisible();
    await typeAtEnd(page);
    await openKeyboard(page, 170);
    await check(page, "ならば 面が幅いっぱいになり、帯、行、タブが隠れる", async () => {
      await expect(async () => {
        expect((await boxOf(sheetPane(page))).width).toBeCloseTo(844, 0);
      }).toPass();
      await expect(frameToolbar(frame)).toBeHidden();
      await expect(frameStatusBar(frame)).toBeHidden();
      await expect(frameFileTabs(frame)).toBeHidden();
      await expect(framePaneTabs(frame)).toBeHidden();
      await expectCursorVisible(page, 170);
    });
    await closeKeyboard(page);
    await check(page, "ならば 左右の並びに戻り、隠れたものが出る", async () => {
      await expect(async () => {
        expect((await boxOf(realFrameElement(page))).x).toBeCloseTo(side.x, 0);
      }).toPass();
      await expect(frameToolbar(frame)).toBeVisible();
      await expect(frameFileTabs(frame)).toBeVisible();
      await expect(framePaneTabs(frame)).toBeVisible();
      await expect(frameStatusBar(frame)).toBeVisible();
    });
  });

  for (const offsetTop of [30, 100]) {
    test(`上端が ${offsetTop}px ずれても広がり、先頭と末尾の行が見えること`, async ({
      page,
      baseURL,
    }) => {
      await openCode(page, baseURL ?? "");
      await typeAtEnd(page);
      await expectVisibleAtOffset(page, 170, offsetTop);
      await expect(async () => {
        expect((await boxOf(sheetPane(page))).y).toBeCloseTo(offsetTop, 0);
      }).toPass();
    });
  }

  test("入力中の面は背後を inert にしたダイアログになり、閉じると戻ること", async ({
    page,
    baseURL,
  }) => {
    await openCode(page, baseURL ?? "");
    await expectModalWhileTyping(page, 170);
  });
});

test.describe("入力中の、幅の狭い低い記事（734×330）", () => {
  test.use({ viewport: { width: 734, height: 330 } });

  test("ファイルのタブと取っ手が隠れ、状態の行は出ず、カーソルの行が見えること", async ({
    page,
    baseURL,
  }) => {
    const frame = realFrame(page);
    await openCode(page, baseURL ?? "");
    // constraint: 低い横向きは状態の行を出さないので、入力の前から隠れている
    const shown = async () => {
      await expect(frameFileTabs(frame)).toBeVisible();
      await expect(frameStatusBar(frame)).toBeHidden();
      await expect(sheetGrab(page)).toBeVisible();
    };
    await shown();
    await typeAtEnd(page);
    await openKeyboard(page, 170);
    await expect(frameFileTabs(frame)).toBeHidden();
    await expect(sheetGrab(page)).toBeHidden();
    await expectCursorVisible(page, 170);
    await closeKeyboard(page);
    await shown();
  });
});

test.describe("入力中の、幅 48rem 以上で高さのある記事（1024×768）", () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test("本文と面が左右に並んだままになること", async ({ page, baseURL }) => {
    await openCode(page, baseURL ?? "");
    const side = await boxOf(realFrameElement(page));
    await editorContent(realFrame(page)).click();
    await openKeyboard(page, 300);
    await expect(articlePlaygroundRoot(page)).toHaveAttribute("data-typing");
    await expect(articlePlaygroundRoot(page)).not.toHaveAttribute("data-expanded");
    expect((await boxOf(realFrameElement(page))).x).toBeCloseTo(side.x, 0);
    await expect(frameToolbar(realFrame(page))).toBeVisible();
  });
});

/** 端末の向き。keyboard は、その向きでキーボードが覆う高さ、top は、面の上端の位置 */
const PORTRAIT = { width: 390, height: 844, keyboard: 400, top: 6 };
const LANDSCAPE = { width: 844, height: 390, keyboard: 180, top: 0 };

/** 面が、上端の位置から、キーボードの上端までを占める */
const expectSheetFits = (page: Page, { height, keyboard, top }: typeof PORTRAIT) =>
  expect(async () => {
    const box = await boxOf(sheetPane(page));
    expect(box.y).toBeCloseTo(top, 0);
    expect(box.height).toBeCloseTo(height - keyboard - top, 0);
  }).toPass();

/** 回す途中の `window` の `resize` だけの段階で、覆う高さの差が閉じたときの範囲に入る向き */
const SMALL_PORTRAIT = { width: 390, height: 664, keyboard: 300, top: 6 };
const SMALL_LANDSCAPE = { width: 664, height: 390, keyboard: 180, top: 6 };

/** 面の高さの指定値（px） */
const sheetHeight = (page: Page) =>
  articlePlaygroundRoot(page).evaluate((element) =>
    Number.parseFloat(element.style.getPropertyValue("--sheet-height")),
  );

for (const [from, to] of [
  [PORTRAIT, LANDSCAPE],
  [LANDSCAPE, PORTRAIT],
  [SMALL_PORTRAIT, SMALL_LANDSCAPE],
  [SMALL_LANDSCAPE, SMALL_PORTRAIT],
] as const) {
  test.describe(`入力中に拡大したまま回す記事の面（${from.width}×${from.height} から）`, () => {
    test.use({ viewport: { width: from.width, height: from.height } });

    test("回した後の高さに合わせ直し、閉じると戻ること", async ({ page, baseURL }) => {
      await installKeyboardHold(page);
      await openCode(page, baseURL ?? "");
      await typeAtEnd(page);
      await openKeyboard(page, from.keyboard, { offsetTop: 100 });
      await openKeyboard(page, from.keyboard, { offsetTop: 100, scale: 2 });
      await expect(articlePlaygroundRoot(page)).toHaveAttribute("data-expanded");
      await holdKeyboard(page, { width: to.width, height: to.height });
      await expect(articlePlaygroundRoot(page)).toHaveAttribute("data-typing");
      expect(await sheetHeight(page)).toBeGreaterThanOrEqual(0);
      await expect(async () => {
        expect((await boxOf(frameCodeScroller(realFrame(page)))).height).toBeGreaterThan(0);
      }).toPass();
      await openKeyboard(page, to.keyboard, { scale: 2 });
      await expect(articlePlaygroundRoot(page)).toHaveAttribute("data-expanded");
      await expect(frameToolbar(realFrame(page))).toBeHidden();
      await expectSheetFits(page, to);
      await expectCursorVisible(page, to.keyboard);
      expect(await mainInert(page)).toBe(true);
      await openKeyboard(page, 0, { scale: 2 });
      await expect(articlePlaygroundRoot(page)).not.toHaveAttribute("data-expanded");
      // constraint: 低い横向きは半分で止まらない。低い横向きで開いた面は、縦向きに回しても全面のままにする
      const low = (size: typeof PORTRAIT) => size.height < 500 && size.width < 768;
      const full = low(from) || low(to);
      await expect(sheetPane(page)).toHaveAttribute("data-at", full ? "full" : "half");
      expect(await mainInert(page)).toBe(full);
    });
  });
}

test.describe("拡大中にキーボードが閉じたと決めるまでの待ち（390×664）", () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test("最後の知らせから 500ms 後に、入力中でなくなること", async ({ page, baseURL }) => {
    await page.clock.install();
    await openCode(page, baseURL ?? "");
    await typeAtEnd(page);
    await openKeyboard(page, 300);
    await openKeyboard(page, 300, { scale: 2 });
    const root = articlePlaygroundRoot(page);
    await expect(root).toHaveAttribute("data-typing");
    await page.clock.pauseAt(Date.now() + 60_000);

    await openKeyboard(page, 0, { scale: 2 });
    await page.clock.runFor(400);
    await page.evaluate(() => window.visualViewport?.dispatchEvent(new Event("scroll")));
    await page.clock.runFor(499);
    await expect(root).toHaveAttribute("data-typing");
    await page.clock.runFor(1);
    await expect(root).not.toHaveAttribute("data-typing");
  });
});

/** 打った目印。入力中の行を見分ける */
const MARKER = "typed-before-rotate";

/** 記事の面が、途中で一度でも入力中でなくなったら印を残す */
const watchTyping = async (page: Page) => {
  await expect(articlePlaygroundRoot(page)).toHaveAttribute("data-typing");
  await articlePlaygroundRoot(page).evaluate((element) => {
    new MutationObserver((records) => {
      // constraint: 通知は後でまとめて届くので、今の属性だけでは、外れて付け直された印を見逃す。前の値が null の記録は、印が無い状態からの変化である
      const removed = records.some((record) => record.oldValue === null);
      if (removed || !element.hasAttribute("data-typing"))
        document.body.dataset["typingEnded"] = "";
    }).observe(element, { attributeFilter: ["data-typing"], attributeOldValue: true });
  });
};

for (const [material, article, server] of [
  ["Node の教材", ARTICLE, SERVER],
  [
    "DB を使う Node の教材",
    "/articles/article-elements/playground-node-db/",
    "article-detail-playground-open-node-pg",
  ],
] as const) {
  // constraint: 配置が替わり終える前に確かめると、フォーカスを移す不具合があっても通る。枠の中のファイルのタブが、横から縦では出て、縦から横では消えるのを待つ
  for (const [from, to, fileTabsAfter] of [
    [LANDSCAPE, PORTRAIT, true],
    [PORTRAIT, LANDSCAPE, false],
  ] as const) {
    test.describe(`入力中に回す${material}（${from.width}×${from.height} から）`, () => {
      test.use({ viewport: { width: from.width, height: from.height } });

      test("打っていた行が見え、フォーカスと元に戻す履歴が残ること", async ({ page, baseURL }) => {
        const frame = realFrame(page);
        await openCode(page, baseURL ?? "", { article, server });
        await typeAtEnd(page);
        await page.keyboard.type(MARKER);
        await openKeyboard(page, from.keyboard);
        await expect(articlePlaygroundRoot(page)).toHaveAttribute("data-expanded");
        await watchTyping(page);
        await page.setViewportSize({ width: to.width, height: to.height });
        await openKeyboard(page, to.keyboard);
        await expectSheetFits(page, to);
        await expectCursorVisible(page, to.keyboard);
        await expect(editorContent(frame)).toBeFocused();
        await page.keyboard.type("-after");
        await expect(frameActiveLine(frame)).toHaveText(`${MARKER}-after`);
        await page.keyboard.press("ControlOrMeta+z");
        await page.keyboard.press("ControlOrMeta+z");
        await expect(frameActiveLine(frame)).not.toContainText(MARKER);
        expect(await page.evaluate(() => document.body.dataset["typingEnded"])).toBeUndefined();
        expect(await mainInert(page)).toBe(true);
      });

      test("入力欄にフォーカスが無いときは、回してもフォーカスを移さないこと", async ({
        page,
        baseURL,
      }) => {
        const frame = realFrame(page);
        await openCode(page, baseURL ?? "", { article, server });
        await typeAtEnd(page);
        // constraint: 記事の面が入力中でないと、回しても入力欄を作り直さないので、キーボードを出してから入力欄のフォーカスを外す
        await openKeyboard(page, from.keyboard);
        await expect(articlePlaygroundRoot(page)).toHaveAttribute("data-expanded");
        await editorContent(frame).blur();
        await expect(editorContent(frame)).not.toBeFocused();
        await expect(frameFileTabs(frame)).toBeVisible({ visible: !fileTabsAfter });
        await page.setViewportSize({ width: to.width, height: to.height });
        await openKeyboard(page, to.keyboard);
        await expect(frameFileTabs(frame)).toBeVisible({ visible: fileTabsAfter });
        await expect(editorContent(frame)).not.toBeFocused();
      });
    });
  }
}

/** SQL の入力欄のカーソルの行が、入力欄と、キーボードを除いて見えている領域に収まる */
const expectSqlCursorVisible = (page: Page, keyboard: number) =>
  expectLineInView(frameSqlActiveLine(realFrame(page)), frameSqlScroller(realFrame(page)), {
    top: 0,
    bottom: (page.viewportSize()?.height ?? 0) - keyboard,
  });

/** SQL だけの教材を開き、入力欄が出るのを待つ */
async function openSqlOnly(page: Page, baseURL: string) {
  await connectRealPlayground(page, baseURL, firstEmbedAsSql);
  await page.goto(`https://fukuemon.dev${ARTICLE}`);
  await page.getByTestId(SERVER).focus();
  await page.keyboard.press("Enter");
  await expect(sqlContent(realFrame(page))).toBeVisible();
  await waitForRaisedSheet(page);
}

/** DB を使う Node の教材を開き、SQL のペインを選ぶ。横向きは枠のタブ、縦向きは記事のバーで選ぶ */
async function openNodeSql(page: Page, baseURL: string) {
  await openCode(page, baseURL, {
    article: "/articles/article-elements/playground-node-db/",
    server: "article-detail-playground-open-node-pg",
  });
  const landscape = page.viewportSize()?.width === LANDSCAPE.width;
  const tab = landscape ? framePaneTab(realFrame(page), "SQL") : barPane(page, "sql");
  await tab.click();
  await expect(sqlContent(realFrame(page))).toBeVisible();
}

/** SQL だけの教材は「query.sql」のタブが、低い横向きの入力中に隠れる */
const expectSqlOnlyTyping = (page: Page, fileTabsShown: boolean) =>
  expect(frameSqlFileTab(realFrame(page))).toBeVisible({ visible: fileTabsShown });

/** DB を使う Node の教材の SQL のペインは、低い横向きの入力中の入力欄が 128px で、縦向きの入力中は高さ 500px 未満の枠でタブの段の分だけ低い 95px になる */
const expectNodeSqlTyping = (page: Page, fileTabsShown: boolean) =>
  expect(frameSqlInput(realFrame(page))).toHaveCSS("height", fileTabsShown ? "95px" : "128px");

for (const [material, open, expectTyping] of [
  ["SQL だけの教材", openSqlOnly, expectSqlOnlyTyping],
  ["DB を使う Node の教材の SQL のペイン", openNodeSql, expectNodeSqlTyping],
] as const) {
  for (const [from, to, fileTabsAfter] of [
    [LANDSCAPE, PORTRAIT, true],
    [PORTRAIT, LANDSCAPE, false],
  ] as const) {
    test.describe(`入力中に回す${material}（${from.width}×${from.height} から）`, () => {
      test.use({ viewport: { width: from.width, height: from.height } });

      test("打っていた行が見え、フォーカスと元に戻す履歴が残ること", async ({ page, baseURL }) => {
        const input = sqlContent(realFrame(page));
        const line = frameSqlActiveLine(realFrame(page));
        await open(page, baseURL ?? "");
        await input.click();
        await page.keyboard.press("ControlOrMeta+End");
        for (let added = 0; added < ADDED_LINES; added += 1) await page.keyboard.press("Enter");
        await page.keyboard.type(MARKER);
        await openKeyboard(page, from.keyboard);
        await expect(articlePlaygroundRoot(page)).toHaveAttribute("data-expanded");
        await watchTyping(page);
        await page.setViewportSize({ width: to.width, height: to.height });
        await openKeyboard(page, to.keyboard);
        await expectSheetFits(page, to);
        await expectSqlCursorVisible(page, to.keyboard);
        await expect(input).toBeFocused();
        await page.keyboard.type("-after");
        await expect(line).toHaveText(`${MARKER}-after`);
        await page.keyboard.press("ControlOrMeta+z");
        await page.keyboard.press("ControlOrMeta+z");
        await expect(line).not.toContainText(MARKER);
        expect(await page.evaluate(() => document.body.dataset["typingEnded"])).toBeUndefined();
        expect(await mainInert(page)).toBe(true);
      });

      test("入力欄にフォーカスが無いときは、回してもフォーカスを移さないこと", async ({
        page,
        baseURL,
      }) => {
        const input = sqlContent(realFrame(page));
        await open(page, baseURL ?? "");
        await input.click();
        // constraint: 記事の面が入力中でないと、回しても入力欄を作り直さないので、キーボードを出してから入力欄のフォーカスを外す
        await openKeyboard(page, from.keyboard);
        await expect(articlePlaygroundRoot(page)).toHaveAttribute("data-expanded");
        await input.blur();
        await expect(input).not.toBeFocused();
        await expectTyping(page, !fileTabsAfter);
        await page.setViewportSize({ width: to.width, height: to.height });
        await openKeyboard(page, to.keyboard);
        await expectTyping(page, fileTabsAfter);
        await expect(input).toBeVisible();
        await expect(input).not.toBeFocused();
      });
    });
  }
}

test.describe("接続できない枠の低い半分の面（320×568）", () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });

  test("最後の行に入力しても、ファイルのタブが動かず、カーソルの行が見えること", async ({
    page,
    baseURL,
  }) => {
    const frame = realFrame(page);
    await delayFrameMessage(page, {
      origin: "https://play.fukuemon.dev",
      type: "connect",
      ms: 600_000,
    });
    await openCode(page, baseURL ?? "");
    await expect(sheetPane(page)).toHaveAttribute("data-at", "half");
    await frameBody(frame).evaluate(() => document.fonts.ready);
    const tabs = frameFileTabs(frame);
    let before = { x: 0, y: 0, width: 0, height: 0 };
    await expect(async () => {
      const previous = before;
      before = await boxOf(tabs);
      expect(before).toEqual(previous);
    }).toPass({ intervals: [500] });

    // constraint: locator の tap は要素を見える位置へ送るので、座標を直接押す
    const code = await boxOf(frameCodeScroller(frame));
    await page.touchscreen.tap(code.x + code.width / 2, code.y + 10);
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type("x");
    await expect(frameActiveLine(frame)).toContainText("x");

    expect((await boxOf(tabs)).y).toBeCloseTo(before.y, 0);
    const pane = await boxOf(realFrameElement(page));
    await expectLineInView(frameActiveLine(frame), frameCodeScroller(frame), {
      top: pane.y,
      bottom: pane.y + pane.height,
    });
    const after = await boxOf(tabs);
    expect(after.y).toBeCloseTo(before.y, 0);
    const band = await boxOf(frameToolbar(frame));
    expect(after.y).toBeGreaterThanOrEqual(band.y + band.height);
  });
});
