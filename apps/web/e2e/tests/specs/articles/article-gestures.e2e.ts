import { expect, test, type Locator, type Page } from "@playwright/test";

import { check, step } from "@fukuemon/e2e/caption";
import { present } from "../../fixtures/present";
import { type StubFrame, stubConnectedPlayground } from "../../fixtures/stub-playground";
import { center, fingers, rest } from "../../fixtures/touch";
import {
  articlePlaygroundRoot,
  barPane,
  barRun,
  barSave,
  barSaveStatus,
  codeOpen,
  frameReceived,
  paneBar,
  playgroundEmbedFrame,
  sheetGrab,
  sheetPane,
} from "../../selectors/article-body";

const ARTICLE = "/articles/article-elements/playground-node/";
const SERVER = "article-detail-playground-open-node-server";
const PORTRAIT = { width: 390, height: 664 };
const LOW = { width: 734, height: 330 };
const SMALL_LOW = { width: 568, height: 320 };
/** 押せる範囲の下限 */
const TARGET = 44;
/** 要素の位置の小数の誤差 */
const SUBPIXEL = 0.5;

test.use({ hasTouch: true, viewport: PORTRAIT });

const stubFrame = (page: Page) =>
  present(page.frames().find((candidate) => candidate.url().includes("play.fukuemon.dev")));

/** 接続したスタブの枠から、状態を知らせる */
async function stubState(page: Page, { pane = "editor", save = "saved" }) {
  const frame = stubFrame(page);
  const state = JSON.stringify({ type: "state", pane, save });
  await frame.evaluate(
    `window.stubSend({ ...${state}, project: new URLSearchParams(location.search).get("project"), boot: "idle", running: false, canRun: true })`,
  );
}

/** 接続したスタブの枠から、npm install の途中かどうかを知らせる */
async function stubInstalling(page: Page, installing: boolean) {
  await stubFrame(page).evaluate(
    `window.stubSend({ type: "install-state", installing: ${installing}, project: new URLSearchParams(location.search).get("project") })`,
  );
}

/** 接続したスタブの枠から、ready を送り直す */
async function stubReady(page: Page) {
  await stubFrame(page).evaluate(
    `window.stubSend({ type: "ready", panes: [{ id: "editor", available: true }], project: new URLSearchParams(location.search).get("project") })`,
  );
}

async function openSheet(page: Page, frame: StubFrame = {}) {
  await stubConnectedPlayground(page, { placesActions: true, ...frame });
  await page.goto(ARTICLE);
  await page.getByTestId(SERVER).click();
  await expect(barPane(page, "terminal")).toBeVisible();
  await expect(sheetPane(page)).toHaveAttribute("data-at", /half|full/);
  // constraint: 開く動きの途中で位置を読むと、指が取っ手とバーに当たらない
  await settledHeight(page);
}

const paneHeight = async (page: Page) => {
  const box = present(await sheetPane(page).boundingBox());
  return (page.viewportSize()?.height ?? 0) - box.y;
};

/** 面の動きが終わった高さを読む */
const settledHeight = async (page: Page) => {
  await sheetPane(page).evaluate((element) =>
    Promise.all(element.getAnimations().map((animation) => animation.finished)),
  );
  return paneHeight(page);
};

const at = (page: Page) => sheetPane(page);
const pressed = (page: Page, pane: Parameters<typeof barPane>[1]) =>
  expect(barPane(page, pane)).toHaveAttribute("aria-pressed", "true");

test.describe("下のバーを上下に引く", () => {
  test("短く下へ引くと面が指に付いて下がり、離すと元の段に戻ること", async ({ page }) => {
    await openSheet(page);
    const half = await paneHeight(page);
    const finger = await fingers(page);
    const from = await center(barPane(page, "editor"));
    await step(page, "もし 下のバーを 30px 下に引く", async () => {
      await finger.start(from);
      await finger.move(from, { x: from.x, y: from.y + 30 });
    });
    await check(page, "ならば 面が指の分だけ下がる", async () => {
      await expect.poll(() => paneHeight(page)).toBeCloseTo(half - 30, -1);
    });
    await rest(page);
    await finger.end();
    await check(page, "ならば 近い段の半分に戻る", async () => {
      await expect(at(page)).toHaveAttribute("data-at", "half");
      expect(await settledHeight(page)).toBeCloseTo(half, 0);
    });
  });

  test("上へ引いて離すと、全面で止まること", async ({ page }) => {
    await openSheet(page);
    const finger = await fingers(page);
    const from = await center(barPane(page, "editor"));
    await finger.drag(from, { x: from.x, y: from.y - 200 });
    await expect(at(page)).toHaveAttribute("data-at", "full");
  });

  test("全面から下へ速く払うと半分、もう一度払うと閉じること", async ({ page }) => {
    await openSheet(page);
    await sheetGrab(page).press("Enter");
    await settledHeight(page);
    const finger = await fingers(page);
    const from = await center(barPane(page, "editor"));
    // constraint: 画面の中で届く短い移動を速い払いにするため、指の知らせを 1 回にする
    const flick = () => finger.flick(from, { x: from.x, y: from.y + 35 });
    await flick();
    await expect(at(page)).toHaveAttribute("data-at", "half");
    await settledHeight(page);
    await flick();
    await expect(at(page)).toHaveAttribute("data-at", "closed");
    await expect(codeOpen(page)).toBeVisible();
  });

  test("引いている途中で指を取られると、引く前の段に戻ること", async ({ page }) => {
    await openSheet(page);
    const half = await paneHeight(page);
    const finger = await fingers(page);
    const from = await center(barPane(page, "editor"));
    await finger.start(from);
    await finger.move(from, { x: from.x, y: from.y - 200 });
    await finger.cancel();
    await expect(articlePlaygroundRoot(page)).not.toHaveAttribute("data-dragging");
    await expect(at(page)).toHaveAttribute("data-at", "half");
    expect(await settledHeight(page)).toBeCloseTo(half, 0);
  });

  test("取っ手を引く途中で指を取られると、引く前の段に戻ること", async ({ page }) => {
    await openSheet(page);
    const half = await paneHeight(page);
    const finger = await fingers(page);
    const from = await center(sheetGrab(page));
    await finger.start(from);
    await finger.move(from, { x: from.x, y: from.y - 200 });
    await finger.cancel();
    await expect(articlePlaygroundRoot(page)).not.toHaveAttribute("data-dragging");
    await expect(at(page)).toHaveAttribute("data-at", "half");
    expect(await settledHeight(page)).toBeCloseTo(half, 0);
  });

  test("「コード」のボタンを上に払っても、面は開かないこと", async ({ page }) => {
    await stubConnectedPlayground(page);
    await page.goto(ARTICLE);
    const finger = await fingers(page);
    const from = await center(codeOpen(page));
    await finger.drag(from, { x: from.x, y: from.y - 300 });
    await expect(at(page)).toHaveAttribute("data-at", "closed");
    await expect(playgroundEmbedFrame(page)).toHaveCount(0);
  });

  test("引いた後も、押すとキーボードでの操作でボタンが働くこと", async ({ page }) => {
    await openSheet(page);
    const finger = await fingers(page);
    const from = await center(barPane(page, "editor"));
    await finger.drag(from, { x: from.x, y: from.y + 20 });
    await barPane(page, "terminal").press("Enter");
    await pressed(page, "terminal");
    await barPane(page, "preview").tap();
    await pressed(page, "preview");
  });

  test("指の下のボタンは、引いた後に押されないこと", async ({ page }) => {
    await openSheet(page);
    const from = await center(barPane(page, "terminal"));
    await step(page, "もし ボタンの上で 20px だけ動かして離す", async () => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x - 20, from.y, { steps: 4 });
      await page.mouse.up();
    });
    await check(page, "ならば 押されず、エディタのまま", async () => {
      await pressed(page, "editor");
      await expect(frameReceived(page, "show-pane")).toHaveCount(1);
    });
  });
});

test("画面の端から始めてバーのボタンの中で離しても、ボタンは押されないこと", async ({ page }) => {
  await openSheet(page);
  const box = present(await barPane(page, "article").boundingBox());
  const y = box.y + box.height / 2;
  await step(page, "もし 端の 16px から横へ 20px 動かして離す", async () => {
    await page.mouse.move(16, y);
    await page.mouse.down();
    await page.mouse.move(36, y, { steps: 4 });
    await page.mouse.up();
  });
  await check(page, "ならば 面は閉じない", async () => {
    await expect(at(page)).toHaveAttribute("data-at", "half");
  });
});

for (const [name, out] of [
  ["左の端の外", { x: 1, up: 0 }],
  ["上", { x: 16, up: 60 }],
] as const) {
  test(`マウスをバーの${name}へ出して戻して離しても、ボタンは押されないこと`, async ({ page }) => {
    await openSheet(page);
    const box = present(await barPane(page, "article").boundingBox());
    const y = box.y + box.height / 2;
    await step(page, `もし 「記事」の上で押し、バーの${name}へ出して戻して離す`, async () => {
      await page.mouse.move(16, y);
      await page.mouse.down();
      await page.mouse.move(out.x, y - out.up);
      await page.mouse.move(16, y);
      // constraint: 出た位置からの戻りを、離したときの速い払いにしない
      await rest(page);
      await page.mouse.up();
    });
    await check(page, "ならば 面は閉じず、段も変わらない", async () => {
      await expect(at(page)).toHaveAttribute("data-at", "half");
      await pressed(page, "editor");
    });
  });
}

test.describe("下のバーを左右に払う", () => {
  const swipe = async (page: Page, dx: number, startX?: number) => {
    const finger = await fingers(page);
    const middle = await center(paneBar(page));
    const from = { x: startX ?? middle.x, y: middle.y };
    await finger.drag(from, { x: from.x + dx, y: from.y });
  };

  test("左に払うと隣の「ログ」へ移り、右に払うと戻り、もう一度で面が閉じること", async ({
    page,
  }) => {
    await openSheet(page, { logAvailable: true });
    await swipe(page, -120);
    await pressed(page, "log");
    await swipe(page, 120);
    await pressed(page, "editor");
    await swipe(page, 120);
    await expect(at(page)).toHaveAttribute("data-at", "closed");
    await expect(paneBar(page)).toBeHidden();
    await expect(codeOpen(page)).toBeVisible();
  });

  test("使えない項目を飛ばして、次の使える項目へ移ること", async ({ page }) => {
    await openSheet(page);
    await swipe(page, -120);
    await pressed(page, "terminal");
  });

  test("画面の端から 24px 以内で始まる払いは受けないこと", async ({ page }) => {
    await openSheet(page);
    await swipe(page, 120, 16);
    await pressed(page, "editor");
    await expect(at(page)).toHaveAttribute("data-at", "half");
    await swipe(page, 120, 40);
    await expect(at(page)).toHaveAttribute("data-at", "closed");
  });

  test("「コード」のボタンを左右に払っても、何も変わらないこと", async ({ page }) => {
    await stubConnectedPlayground(page);
    await page.goto(ARTICLE);
    const finger = await fingers(page);
    for (const dx of [-120, 30]) {
      const from = await center(codeOpen(page));
      await finger.drag(from, { x: from.x + dx, y: from.y });
      await expect(at(page)).toHaveAttribute("data-at", "closed");
      await expect(playgroundEmbedFrame(page)).toHaveCount(0);
    }
  });

  test("バーを横に送れる幅では、画面を切り替えずにバーが動くこと", async ({ page }) => {
    await page.setViewportSize({ width: 240, height: 640 });
    await openSheet(page);
    const scrolled = () => paneBar(page).evaluate((element) => element.scrollLeft);
    await expect(paneBar(page)).toHaveAttribute("data-scrolls", "");
    const before = await scrolled();
    await swipe(page, -100, 150);
    await check(page, "ならば バーだけが動く", async () => {
      await expect.poll(scrolled).toBeGreaterThan(before);
      await pressed(page, "editor");
    });
  });

  test("面の中のコードの上で左右になぞっても、画面が切り替わらないこと", async ({ page }) => {
    await openSheet(page);
    const finger = await fingers(page);
    const from = await center(playgroundEmbedFrame(page));
    await finger.drag(from, { x: from.x - 150, y: from.y });
    await pressed(page, "editor");
  });
});

test.describe("動いている途中の面に、下のバーで触れる", () => {
  /** 半分から全面へゆっくり動かし、動いている途中にする。半分の段の高さを返す */
  async function startSliding(page: Page) {
    await openSheet(page);
    await sheetPane(page).evaluate((element) => {
      element.style.transitionDuration = "4s";
    });
    const half = await settledHeight(page);
    await sheetGrab(page).press("Enter");
    await expect.poll(() => paneHeight(page)).toBeGreaterThan(half + 20);
    return half;
  }

  /** 引く操作が残らず、面が全面の段の高さにある */
  async function expectAtFull(page: Page) {
    await expect(articlePlaygroundRoot(page)).not.toHaveAttribute("data-dragging");
    await expect(at(page)).toHaveAttribute("data-at", "full");
    expect(await settledHeight(page)).toBeCloseTo(PORTRAIT.height - 14, 0);
  }

  test("触れた位置で止まり、引くと指に付くこと", async ({ page }) => {
    const half = await startSliding(page);
    const finger = await fingers(page);
    const from = await center(barPane(page, "editor"));
    await finger.start(from);
    const held = await paneHeight(page);
    expect(held).toBeLessThan(PORTRAIT.height - 60);
    await check(page, "ならば 触れた位置で止まる", async () => {
      await rest(page, 300);
      expect(await paneHeight(page)).toBeCloseTo(held, 0);
    });
    await finger.move(from, { x: from.x, y: from.y + 30 });
    await expect.poll(() => paneHeight(page)).toBeCloseTo(held - 30, -1);
    await rest(page);
    await finger.end();
    await expect(articlePlaygroundRoot(page)).not.toHaveAttribute("data-dragging");
    await expect(at(page)).toHaveAttribute("data-at", /^(half|full)$/);
    await settledHeight(page);
    const gap = await sheetPane(page).evaluate(
      (element, stops) =>
        innerHeight -
        element.getBoundingClientRect().top -
        (element.dataset["at"] === "full" ? stops.full : stops.half),
      { half, full: PORTRAIT.height - 14 },
    );
    expect(gap).toBeCloseTo(0, 0);
  });

  test("押しただけで離すと、行き先の段まで動き、押したボタンも働くこと", async ({ page }) => {
    await startSliding(page);
    const finger = await fingers(page);
    await finger.start(await center(barPane(page, "terminal")));
    await finger.end();
    await pressed(page, "terminal");
    await expectAtFull(page);
  });

  test("指を取られても、行き先の段まで動くこと", async ({ page }) => {
    await startSliding(page);
    const finger = await fingers(page);
    await finger.start(await center(barPane(page, "editor")));
    await finger.cancel();
    await expectAtFull(page);
  });

  test("動かす前にマウスがバーの外で離れても、行き先の段まで動くこと", async ({ page }) => {
    await startSliding(page);
    const bar = present(await paneBar(page).boundingBox());
    await page.mouse.move(bar.x + bar.width / 2, bar.y + 2);
    await page.mouse.down();
    await page.mouse.move(bar.x + bar.width / 2, bar.y - 3);
    await page.mouse.up();
    await expectAtFull(page);
  });

  test("左右に払うと、隣の画面へ移り、面は行き先の段まで動くこと", async ({ page }) => {
    await startSliding(page);
    const finger = await fingers(page);
    const from = await center(paneBar(page));
    await finger.drag(from, { x: from.x - 120, y: from.y });
    await pressed(page, "terminal");
    await expectAtFull(page);
  });

  test("閉じている途中の面があっても、バーは消えて「コード」が出ること", async ({ page }) => {
    await openSheet(page);
    await sheetPane(page).evaluate((element) => {
      element.style.transitionDuration = "2s";
    });
    await barPane(page, "article").press("Enter");
    await expect(paneBar(page)).toBeHidden();
    await expect(codeOpen(page)).toBeVisible();
    await expect(at(page)).toHaveAttribute("data-at", "closed");
    await expect(sheetPane(page)).toBeHidden();
  });
});

test.describe("取っ手を引く", () => {
  test("面が動いている途中で触れると、その位置で止まって指に付くこと", async ({ page }) => {
    await openSheet(page);
    await sheetPane(page).evaluate((element) => {
      element.style.transitionDuration = "4s";
    });
    const half = await settledHeight(page);
    await sheetGrab(page).press("Enter");
    await expect.poll(() => paneHeight(page)).toBeGreaterThan(half + 20);
    const finger = await fingers(page);
    const from = await center(sheetGrab(page));
    await finger.start(from);
    const held = await paneHeight(page);
    // constraint: 行き先の段まで飛ばずに、動いている途中で止まる
    expect(held).toBeLessThan(PORTRAIT.height - 60);
    await check(page, "ならば 触れた位置で止まる", async () => {
      await rest(page, 300);
      expect(await paneHeight(page)).toBeCloseTo(held, 0);
    });
    await finger.move(from, { x: from.x, y: from.y + 60 });
    await expect.poll(() => paneHeight(page)).toBeCloseTo(held - 60, -1);
    await finger.end();
  });

  test("2 本目の指が取っ手に触れても、1 本目の指の位置の段に止まること", async ({ page }) => {
    await openSheet(page);
    const finger = await fingers(page);
    const from = await center(sheetGrab(page));
    const to = { x: from.x, y: from.y - 160 };
    await finger.start(from);
    await finger.move(from, to);
    await finger.start(to, { x: to.x + 20, y: to.y });
    await finger.end();
    await expect(articlePlaygroundRoot(page)).not.toHaveAttribute("data-dragging");
    await expect(at(page)).toHaveAttribute("data-at", "full");
  });

  test("引いた後の click では、段が替わらないこと", async ({ page }) => {
    await openSheet(page);
    const from = await center(sheetGrab(page));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, from.y - 160, { steps: 6 });
    await page.mouse.up();
    await expect(at(page)).toHaveAttribute("data-at", "full");
  });

  test("引いている間に画面の向きが変わると、面は途中の高さで残らないこと", async ({ page }) => {
    await openSheet(page);
    const finger = await fingers(page);
    const from = await center(sheetGrab(page));
    await finger.start(from);
    await finger.move(from, { x: from.x, y: from.y - 60 });
    await page.setViewportSize(LOW);
    await expect(articlePlaygroundRoot(page)).not.toHaveAttribute("data-dragging");
    await expect.poll(() => settledHeight(page)).toBe(LOW.height - 6);
    await finger.end();
    await expect(at(page)).toHaveAttribute("data-at", "full");
  });
});

test("押している間だけ、バーのボタンの色が変わること", async ({ page }) => {
  await openSheet(page);
  const color = () =>
    barPane(page, "terminal").evaluate((element) => getComputedStyle(element).backgroundColor);
  const before = await color();
  const from = await center(barPane(page, "terminal"));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await expect.poll(color).not.toBe(before);
  await page.mouse.move(0, 0);
  await page.mouse.up();
  await expect.poll(color).toBe(before);
});

test("動きを減らす設定では、面が指に付いて動き、離した後は動きを見せないこと", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openSheet(page);
  const half = await paneHeight(page);
  const finger = await fingers(page);
  const from = await center(sheetGrab(page));
  await finger.start(from);
  await finger.move(from, { x: from.x, y: from.y - 160 });
  await expect.poll(() => paneHeight(page)).toBeCloseTo(half + 160, -1);
  await finger.end();
  await expect(at(page)).toHaveAttribute("data-at", "full");
  const duration = await sheetPane(page).evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).transitionDuration),
  );
  expect(duration).toBeLessThan(0.001);
});

/** 横 1 列の各ボタンの位置と大きさ */
const rowBoxes = async (page: Page) => {
  const buttons = [
    ...(["article", "editor", "log", "terminal", "preview", "sql"] as const).map((pane) =>
      barPane(page, pane),
    ),
    barSave(page),
    barRun(page),
  ];
  return Promise.all(buttons.map(async (button) => present(await button.boundingBox())));
};

test.describe("低い横向き", () => {
  test.use({ viewport: LOW });

  test("右下に「コード」のボタンが出て、押すと全面で開き、Esc で戻ること", async ({ page }) => {
    await stubConnectedPlayground(page, { placesActions: true });
    await page.goto(ARTICLE);
    await check(page, "ならば 右下にボタンが出る", async () => {
      const box = present(await codeOpen(page).boundingBox());
      expect(box.x + box.width).toBeCloseTo(LOW.width - 12, 0);
      expect(box.y + box.height).toBeLessThanOrEqual(LOW.height);
      expect(box.y + box.height).toBeGreaterThan(LOW.height - 24);
    });
    await codeOpen(page).click();
    await expect(at(page)).toHaveAttribute("data-at", "full");
    await expect(paneBar(page)).toBeVisible();
    await sheetGrab(page).press("Escape");
    await check(page, "ならば 面が閉じ、「コード」が出る", async () => {
      await expect(at(page)).toHaveAttribute("data-at", "closed");
      await expect(codeOpen(page)).toBeFocused();
    });
  });

  test("エディタを開くと全面で開き、バーと「保存」「実行」が横 1 列に並ぶこと", async ({
    page,
  }) => {
    await openSheet(page);
    await expect(at(page)).toHaveAttribute("data-at", "full");
    await expect(playgroundEmbedFrame(page)).toBeVisible();
    await expect(frameReceived(page, "place-actions")).toContainText('"inFrame":false');
    const bar = present(await paneBar(page).boundingBox());
    for (const button of [barSave(page), barRun(page)]) {
      const box = present(await button.boundingBox());
      expect(box.x).toBeGreaterThan(bar.x + bar.width - SUBPIXEL);
      expect(box.y + box.height / 2).toBeCloseTo(bar.y + bar.height / 2, 0);
    }
  });

  for (const viewport of [LOW, SMALL_LOW]) {
    test(`横 1 列の各ボタンは 44px 以上で重ならないこと（${viewport.width}×${viewport.height}）`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await openSheet(page, { sql: true });
      const boxes = await rowBoxes(page);
      for (const [index, box] of boxes.entries()) {
        expect(box.width).toBeGreaterThanOrEqual(TARGET);
        expect(box.height).toBeGreaterThanOrEqual(TARGET);
        for (const other of boxes.slice(index + 1)) {
          const apart =
            box.x + box.width <= other.x + SUBPIXEL || other.x + other.width <= box.x + SUBPIXEL;
          expect(apart).toBe(true);
        }
      }
    });
  }

  test("全面で開いた面は、縦向きに戻しても全面のままであること", async ({ page }) => {
    await openSheet(page);
    await expect(at(page)).toHaveAttribute("data-at", "full");
    await page.setViewportSize(PORTRAIT);
    await expect(at(page)).toHaveAttribute("data-at", "full");
    await expect.poll(() => settledHeight(page)).toBeCloseTo(PORTRAIT.height - 14, 0);
  });

  test("取っ手を押すと面が閉じ、「コード」のボタンが出ること", async ({ page }) => {
    await openSheet(page);
    await sheetGrab(page).press("Enter");
    await expect(at(page)).toHaveAttribute("data-at", "closed");
    await expect(codeOpen(page)).toBeInViewport({ ratio: 1 });
  });

  test("取っ手を横に動かして中で離しても、面は閉じないこと", async ({ page }) => {
    await openSheet(page);
    const from = await center(sheetGrab(page));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 20, from.y, { steps: 4 });
    await page.mouse.up();
    await expect(at(page)).toHaveAttribute("data-at", "full");
  });

  test("途中まで引いて離すと、全面か閉じた状態で止まること", async ({ page }) => {
    await openSheet(page);
    const finger = await fingers(page);
    const from = await center(sheetGrab(page));
    await finger.drag(from, { x: from.x, y: from.y + 100 });
    await expect(at(page)).toHaveAttribute("data-at", "full");
    expect(await settledHeight(page)).toBe(LOW.height - 6);
    await finger.drag(from, { x: from.x, y: from.y + 220 });
    await expect(at(page)).toHaveAttribute("data-at", "closed");
  });

  test("半分の高さに近い位置まで引いて離しても、閉じること", async ({ page }) => {
    await page.setViewportSize({ width: LOW.width, height: 480 });
    await openSheet(page);
    const finger = await fingers(page);
    const from = await center(sheetGrab(page));
    await finger.drag(from, { x: from.x, y: from.y + 270 });
    await expect(at(page)).toHaveAttribute("data-at", "closed");
  });

  test("「保存」はエディタだけに出て、フォーカスは選んだペインのボタンへ移ること", async ({
    page,
  }) => {
    await openSheet(page, { logAvailable: true });
    await expect(barSave(page)).toBeVisible();
    await barSave(page).focus();
    // constraint: バーを押すと枠へフォーカスが移るので、枠がペインを替えた知らせで確かめる
    await stubState(page, { pane: "log" });
    await expect(barSave(page)).toBeHidden();
    await expect(barRun(page)).toBeVisible();
    await expect(barPane(page, "log")).toBeFocused();
  });

  test("「保存」の印と読み上げの説明が、枠の保存の状態に合うこと", async ({ page }) => {
    await openSheet(page);
    await expect(barSaveStatus(page)).toHaveText("保存済み");
    await stubState(page, { save: "failed" });
    await expect(barSave(page)).toHaveAttribute("data-state", "failed");
    await expect(barSave(page)).toHaveAccessibleDescription("保存できませんでした");
  });

  test("npm install の途中は「保存」の説明が「読み込み中」になり、終わると保存の状態に戻ること", async ({
    page,
  }) => {
    await openSheet(page);
    await stubInstalling(page, true);
    await expect(barSave(page)).toHaveAccessibleDescription("読み込み中");
    await expect(barSave(page)).toHaveAttribute("data-state", "saved");
    await stubState(page, { save: "unsaved" });
    await expect(barSave(page)).toHaveAttribute("data-state", "unsaved");
    await expect(barSave(page)).toHaveAccessibleDescription("読み込み中");
    await stubState(page, { save: "unavailable" });
    await expect(barSave(page)).toHaveAccessibleDescription("保存できません");
    await stubState(page, { save: "unsaved" });
    await expect(barSave(page)).toHaveAttribute("data-state", "unsaved");
    await expect(barSave(page)).toHaveAccessibleDescription("読み込み中");
    await stubInstalling(page, false);
    await expect(barSave(page)).toHaveAccessibleDescription("未保存");
  });

  test("枠が接続し直すか読み込み直すと、前の「読み込み中」が残らないこと", async ({ page }) => {
    await openSheet(page);
    await stubInstalling(page, true);
    await expect(barSave(page)).toHaveAccessibleDescription("読み込み中");
    await stubReady(page);
    await expect(barSave(page)).toHaveAccessibleDescription("保存済み");
    await stubInstalling(page, true);
    await expect(barSave(page)).toHaveAccessibleDescription("読み込み中");
    await playgroundEmbedFrame(page).evaluate((frame: HTMLIFrameElement) => {
      frame.contentWindow?.location.replace(frame.src);
    });
    await expect(frameReceived(page, "connect")).toHaveCount(1);
    await expect(barSave(page)).toHaveAccessibleDescription("保存済み");
  });

  test("縦向きに戻すと、「保存」と「実行」を枠の帯に戻し、フォーカスは選んだペインのボタンへ移ること", async ({
    page,
  }) => {
    await openSheet(page);
    await barRun(page).focus();
    await page.setViewportSize(PORTRAIT);
    await expect(frameReceived(page, "place-actions").last()).toContainText('"inFrame":true');
    await expect(barRun(page)).toBeHidden();
    await expect(barSave(page)).toBeHidden();
    await expect(barPane(page, "editor")).toBeFocused();
  });
});

test.describe("200% に拡大した縦向き", () => {
  const boxOf = async (locator: Locator) => present(await locator.boundingBox());

  async function openZoomed(page: Page, width: number) {
    await openSheet(page, { sql: true, logAvailable: true });
    await page.setViewportSize({ width, height: 332 });
    await settledHeight(page);
  }

  const inBar = async (page: Page, pane: Parameters<typeof barPane>[1]) => {
    const bar = await boxOf(paneBar(page));
    const item = await boxOf(barPane(page, pane));
    expect(item.x).toBeGreaterThanOrEqual(bar.x - SUBPIXEL);
    expect(item.x + item.width).toBeLessThanOrEqual(bar.x + bar.width + SUBPIXEL);
  };

  /** 項目を 1 つずつ左端へ送り、全体がバーの中に見えることを確かめる */
  const allInBar = async (page: Page, panes: readonly Parameters<typeof barPane>[1][]) => {
    for (const pane of panes) {
      await barPane(page, pane).evaluate((element) =>
        element.scrollIntoView({ inline: "start", block: "nearest" }),
      );
      await inBar(page, pane);
    }
  };
  const PANES = ["article", "editor", "log", "terminal", "preview", "sql"] as const;

  const actionWidths = async (page: Page, width: number) => {
    for (const button of [barSave(page), barRun(page)]) {
      expect((await boxOf(button)).width).toBeCloseTo(width, 0);
      expect(await button.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      );
    }
    const run = await boxOf(barRun(page));
    expect(run.x + run.width).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
  };

  for (const width of [180, 195, 221]) {
    test(`幅 ${width}px では、「保存」「実行」が 44px になり、バーを横に送るとどの項目も全部見えること`, async ({
      page,
    }) => {
      await openZoomed(page, width);
      await actionWidths(page, TARGET);
      await allInBar(page, PANES);
    });
  }

  test("幅 222px では、「保存」「実行」は 60px のままで、バーを横に送るとどの項目も全部見えること", async ({
    page,
  }) => {
    await openZoomed(page, 222);
    await actionWidths(page, 60);
    await allInBar(page, PANES);
  });
});

test("半分の高さのまま横向きにすると全面になり、縦向きに戻すと半分に戻ること", async ({ page }) => {
  await openSheet(page);
  await expect(at(page)).toHaveAttribute("data-at", "half");
  await page.setViewportSize(LOW);
  await expect(at(page)).toHaveAttribute("data-at", "full");
  await page.setViewportSize(PORTRAIT);
  await expect(at(page)).toHaveAttribute("data-at", "half");
});

test("幅 768px 以上の低い画面では、バーの並びを変えないこと", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await stubConnectedPlayground(page);
  await page.goto(ARTICLE);
  await page.getByTestId(SERVER).click();
  await expect(paneBar(page)).toBeHidden();
  await expect(barSave(page)).toBeHidden();
  await expect(codeOpen(page)).toBeHidden();
});
