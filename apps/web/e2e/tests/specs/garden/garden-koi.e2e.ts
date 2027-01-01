import { expect, test, type Page } from "@playwright/test";

import {
  careerBody,
  gardenContent,
  htmlElement,
  profileLinks,
  profileText,
} from "../../selectors/garden";
import { zoomButton, zoomDialog } from "../../selectors/works";
import { canvasPng } from "../../widgets/actions/canvas-png";
import { disableSceneTimeout, holdBuild, releaseBuild } from "../../widgets/actions/hold-build";
import { keepWebglFrame } from "../../widgets/actions/keep-webgl-frame";
import { meanDiff } from "../../widgets/actions/mean-diff";
import { pauseClock } from "../../widgets/actions/pause-clock";
import { presetSettings } from "../../widgets/actions/preset-settings";
import {
  moveMouseAtOnce,
  penPress,
  pressOn,
  sendPointers,
  swipe,
} from "../../widgets/actions/press";
import { measureDraws, probeDraws } from "../../widgets/actions/probe-draws";
import { seenBefore } from "../../widgets/actions/seen-before";
import { waitForPresentedFrames } from "../../widgets/waits/presented-frames";

// constraint: SwiftShader は場面の準備に数秒かかるので、テストの時間の上限を 3 倍にする
test.beforeEach(() => test.slow());
test.use({ viewport: { width: 960, height: 540 }, colorScheme: "light" });

const KOI_FILE = /\/_astro\/garden-koi\.adapter-.*\.js$/;
const ENTRY_FILE = /\/_astro\/garden-entry\.adapter-.*\.js$/;

/** 960×540 で、巻末の池と、プロフィールの砂の上の点 */
const POND = { x: 560, y: 410 } as const;
const SAND = { x: 700, y: 420 } as const;

/** 960×540 で、設定の面の下に見えている砂の点 */
const LOW_SAND = { x: 700, y: 500 } as const;

/** 960×540 で、プロフィールの本文の下の端の点。`TEXT_EDGE_SCROLL` までスクロールすると本文が上へ外れて砂になる */
const TEXT_EDGE = { x: 410, y: 415 } as const;
const TEXT_EDGE_SCROLL = 60;

const around = ({ x, y }: { x: number; y: number }) => ({
  x: x - 90,
  y: y - 60,
  width: 180,
  height: 120,
});

/** 本文を包む要素が待ち受けているイベントの名前 */
const surfaceListeners = async (page: Page): Promise<string[]> => {
  const session = await page.context().newCDPSession(page);
  const { result } = await session.send("Runtime.evaluate", {
    expression: 'document.querySelector("[data-garden-content]")',
  });
  const { listeners } = await session.send("DOMDebugger.getEventListeners", {
    objectId: result.objectId ?? "",
  });
  await session.detach();
  return listeners.map((listener) => listener.type);
};

/** 鯉と砂のファイルの読み込みの記録が、`mark` の印より後に始まっていることを待つ */
const expectKoiAfter = (page: Page, mark: string) =>
  expect
    .poll(() =>
      page.evaluate((name) => {
        const from = performance.getEntriesByName(name)[0]?.startTime;
        const file = performance
          .getEntriesByType("resource")
          .find((entry) => entry.name.includes("/garden-koi.adapter-"));
        return from !== undefined && file !== undefined && file.startTime >= from;
      }, mark),
    )
    .toBe(true);

/** 舞う物の無い夏の昼で庭を開き、鯉と砂のファイルが庭に足されるまで待つ */
const openGarden = async (page: Page, motion: "on" | "off" = "on"): Promise<void> => {
  await seenBefore(page);
  await keepWebglFrame(page);
  await probeDraws(page);
  await presetSettings(page, { motion, season: "summer", time: "day" });
  const koi = page.waitForResponse(KOI_FILE);
  await page.goto("/");
  await expect(htmlElement(page)).toHaveClass(/garden-ready/);
  await koi;
  await expect.poll(() => surfaceListeners(page)).toContain("click");
  await waitForPresentedFrames(page, 3);
};

/** 時計を止めた庭を進めて、砂の輪の描画の呼び出しを数える */
const sandRings = async (page: Page): Promise<number> => {
  await advance(page, 5);
  const { sand, all } = await measureDraws(page, () => advance(page, 1));
  expect(all).toBeGreaterThan(0);
  return sand.calls;
};

const cursor = (page: Page) => page.evaluate(() => document.documentElement.style.cursor);

/** 位置にある要素が、反応しない本文の塊の中か */
const isOverText = (page: Page, point: { x: number; y: number }) =>
  page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest("[data-garden-margin]") != null,
    point,
  );

const picture = (page: Page, point: { x: number; y: number }) =>
  canvasPng(page.getByTestId("top-garden-scene"), around(point));

/** 時計を止めた庭を、1 コマ 50ms で `count` コマ進める */
const advance = async (page: Page, count: number): Promise<void> => {
  for (let i = 0; i < count; i++) await page.clock.fastForward(50);
};

const scrollToColophon = (page: Page) =>
  page
    .getByTestId("top-garden-colophon")
    .evaluate((el) => el.scrollIntoView({ block: "nearest", inline: "nearest" }));

test("庭を開いた場合、鯉と砂のファイルを庭の表示の後に読み込み、入口は 1 回だけ実行すること", async ({
  page,
}) => {
  const statuses: [string, number][] = [];
  page.on("response", (response) => {
    const url = response.url();
    if (KOI_FILE.test(url)) statuses.push(["koi", response.status()]);
    if (ENTRY_FILE.test(url)) statuses.push(["entry", response.status()]);
  });

  await openGarden(page);
  await expectKoiAfter(page, "garden-scene-ready");
  const timing = await page.evaluate(() => ({
    scenes: performance.getEntriesByName("garden-scene-ready").length,
    canvases: document.querySelectorAll("[data-garden-stage] canvas").length,
  }));

  expect({ statuses, ...timing }).toStrictEqual({
    statuses: [
      ["entry", 200],
      ["koi", 200],
    ],
    scenes: 1,
    canvases: 1,
  });
});

for (const how of ["スキップした", "最後まで見た"] as const) {
  test(`初回の訪問でイントロを${how}場合、鯉と砂のファイルをイントロの終わりの後に読み込むこと`, async ({
    page,
  }) => {
    const koi = page.waitForResponse(KOI_FILE);
    await page.goto("/");
    await expect(htmlElement(page)).toHaveClass(/scene-ready/);
    if (how === "スキップした") await page.keyboard.press("Escape");
    await (await koi).finished();

    await expectKoiAfter(page, "garden-intro-done");
  });
}

test("初回の訪問でスキップの最後の絵を描けなかった場合、鯉と砂のファイルを読み込まないこと", async ({
  page,
}) => {
  const requested: string[] = [];
  page.on("request", (request) => {
    if (KOI_FILE.test(request.url())) requested.push(request.url());
  });
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const draw = proto.drawElements;
    proto.drawElements = function (...args) {
      if (document.documentElement.classList.contains("no-anim")) throw new Error("描画の失敗");
      return draw.apply(this, args);
    };
  });
  await page.goto("/");
  await expect(htmlElement(page)).toHaveClass(/scene-ready/);

  await page.keyboard.press("Escape");
  await expect(htmlElement(page)).not.toHaveClass(/stage-on|scene-ready/);
  await waitForPresentedFrames(page, 10);

  expect(requested).toStrictEqual([]);
});

// constraint: iOS の Safari は、click に応える要素が押した場所の祖先に無いと click を作らない。Chromium では再現しないので、待ち受けの位置を確かめる
test("庭を開いた場合、押す操作の click を本文を包む要素で受けること", async ({ page }) => {
  await openGarden(page);

  expect(await surfaceListeners(page)).toContain("click");
});

test("庭の組み立ての途中で庭の表示をオフにした場合、鯉と砂のファイルを読み込まないこと", async ({
  page,
}) => {
  const requested: string[] = [];
  page.on("request", (request) => {
    if (KOI_FILE.test(request.url())) requested.push(request.url());
  });
  await disableSceneTimeout(page);
  await seenBefore(page);
  await holdBuild(page);
  await page.goto("/");
  await expect(htmlElement(page)).toHaveClass(/scene-building/);
  const whileBuilding = requested.length;

  await page.evaluate(() =>
    document.querySelector<HTMLButtonElement>('[data-setting="garden"]')?.click(),
  );
  await releaseBuild(page);
  await expect(htmlElement(page)).not.toHaveClass(/stage-on|scene-building|scene-ready/);
  await waitForPresentedFrames(page, 10);

  expect([whileBuilding, requested.length]).toStrictEqual([0, 0]);
});

test("鯉と砂のファイルを読み込めなかった場合、庭を出したままにすること", async ({ page }) => {
  await seenBefore(page);
  await page.route(KOI_FILE, (route) => route.abort());
  const warned = page.waitForEvent("console", (message) => message.type() === "warning");

  await page.goto("/");
  await warned;

  await expect(htmlElement(page)).toHaveClass(/garden-ready/);
});

test("巻末の池が表示されている場合、鯉が 1 コマに 1 回ずつ描かれ、泳いで動くこと", async ({
  page,
}) => {
  await page.clock.install();
  await openGarden(page);
  await pauseClock(page);
  await scrollToColophon(page);
  await advance(page, 30);

  const first = (await measureDraws(page, () => advance(page, 1))).koi;
  await advance(page, 40);
  const second = (await measureDraws(page, () => advance(page, 1))).koi;

  // constraint: 鯉は 6 匹で、1 匹の描画は 1 回である。描画のループが 2 つあると倍になる
  expect([first.calls, second.calls]).toStrictEqual([6, 6]);
  expect(first.pixels).toBeGreaterThan(100);
  expect(
    Math.hypot(
      second.sumX / second.pixels - first.sumX / first.pixels,
      second.sumY / second.pixels - first.sumY / first.pixels,
    ),
  ).toBeGreaterThan(1);
});

test("池を押した場合、波紋が描かれること", async ({ page }) => {
  await page.clock.install();
  await openGarden(page);
  await pauseClock(page);
  await scrollToColophon(page);
  await advance(page, 30);

  await page.mouse.click(POND.x, POND.y);
  await advance(page, 5);
  const { pond } = await measureDraws(page, () => advance(page, 1));

  expect(pond.pixels).toBeGreaterThan(0);
});

test.describe("画素の倍率 0.5", () => {
  // constraint: 輪が消えるまで 240 コマを描くので、等倍では CI の SwiftShader で 1 分を超え、90 秒の上限に届く(2026-12-27 に PR 708 の CI で 78 秒と 90 秒超)。画素の数だけを減らし、画面の配置と押す点は変えない
  test.use({ deviceScaleFactor: 0.5 });

  test("砂を押した場合、輪の模様が描かれ、11 秒を過ぎると描かれなくなること", async ({ page }) => {
    await page.clock.install();
    await openGarden(page);
    await pauseClock(page);
    await advance(page, 2);

    await page.mouse.click(SAND.x, SAND.y);
    await advance(page, 60);
    const ringed = await measureDraws(page, () => advance(page, 1));
    await advance(page, 180);
    const faded = await measureDraws(page, () => advance(page, 1));

    expect(ringed.sand.pixels).toBeGreaterThan(100);
    expect(faded.all).toBeGreaterThan(0);
    expect(faded.sand.calls).toBe(0);
  });
});

test("本文の中、リンク、popover を閉じる操作、なぞる操作では反応せず、ペンで押すと反応すること", async ({
  page,
}) => {
  await page.clock.install();
  await openGarden(page);
  await pauseClock(page);
  await advance(page, 2);

  await pressOn(careerBody(page).first(), LOW_SAND);
  expect(await sandRings(page)).toBe(0);
  await pressOn(profileLinks(page).first(), LOW_SAND);
  expect(await sandRings(page)).toBe(0);

  await page.evaluate(() => document.querySelector<HTMLElement>("[popover]")?.showPopover());
  await page.mouse.click(LOW_SAND.x, LOW_SAND.y);
  await expect(page.getByTestId("site-settings-dialog")).toBeHidden();
  expect(await sandRings(page)).toBe(0);

  await page.mouse.move(LOW_SAND.x, LOW_SAND.y);
  await page.mouse.down();
  await page.mouse.move(LOW_SAND.x - 40, LOW_SAND.y);
  await page.mouse.up();
  expect(await sandRings(page)).toBe(0);

  const inText = await profileText(page).boundingBox();
  await page.mouse.move((inText?.x ?? 0) + 5, (inText?.y ?? 0) + 5);
  await page.mouse.down();
  await page.mouse.move(LOW_SAND.x, LOW_SAND.y);
  await page.mouse.up();
  expect(await sandRings(page)).toBe(0);

  await penPress(page, LOW_SAND);
  expect(await sandRings(page)).toBeGreaterThan(0);
});

test("押したまま砂の上を往復してなぞった場合、輪の模様を描かないこと", async ({ page }) => {
  await page.clock.install();
  await openGarden(page);
  await pauseClock(page);
  await advance(page, 2);

  await page.mouse.move(LOW_SAND.x, LOW_SAND.y);
  await page.mouse.down();
  await page.mouse.move(LOW_SAND.x - 40, LOW_SAND.y);
  await page.mouse.move(LOW_SAND.x, LOW_SAND.y);
  await page.mouse.up();

  expect(await sandRings(page)).toBe(0);
});

test("右クリックの後に押し始めの無い click が届いた場合、輪の模様を描かないこと", async ({
  page,
}) => {
  await page.clock.install();
  await openGarden(page);
  await pauseClock(page);
  await advance(page, 2);

  await page.mouse.click(LOW_SAND.x, LOW_SAND.y, { button: "right" });
  await sendPointers(gardenContent(page), LOW_SAND, [["click", 1]]);

  expect(await sandRings(page)).toBe(0);
});

test("押している指の cancel の後は輪の模様を描かず、別の指の cancel の後は描くこと", async ({
  page,
}) => {
  await page.clock.install();
  await openGarden(page);
  await pauseClock(page);
  await advance(page, 2);

  await sendPointers(gardenContent(page), LOW_SAND, [
    ["pointerdown", 1],
    ["pointercancel", 1],
    ["click", 1],
  ]);
  expect(await sandRings(page)).toBe(0);

  await sendPointers(gardenContent(page), LOW_SAND, [
    ["pointerdown", 1],
    ["pointercancel", 2],
    ["click", 1],
  ]);
  expect(await sandRings(page)).toBeGreaterThan(0);
});

test("マウスを砂の上に置いたまま、砂が下に残るスクロールをした場合はカーソルを保ち、アニメーションをオフにした場合は戻すこと", async ({
  page,
}) => {
  await openGarden(page);
  await page.mouse.move(SAND.x, SAND.y);
  await expect.poll(() => cursor(page)).toBe("pointer");

  await page.evaluate(() => scrollBy(0, 10));
  await waitForPresentedFrames(page, 10);
  await expect.poll(() => cursor(page)).toBe("pointer");

  await page.evaluate(() =>
    document.querySelector<HTMLButtonElement>('[data-setting="motion"]')?.click(),
  );
  await expect.poll(() => cursor(page)).toBe("");
});

test("マウスを置いたままスクロールして、下に本文か砂が来た場合、カーソルを合わせること", async ({
  page,
}) => {
  await openGarden(page);
  await page.mouse.move(TEXT_EDGE.x, TEXT_EDGE.y);
  expect(await isOverText(page, TEXT_EDGE)).toBe(true);
  await waitForPresentedFrames(page, 3);
  expect(await cursor(page)).toBe("");

  await page.evaluate((y) => scrollTo(0, y), TEXT_EDGE_SCROLL);
  expect(await isOverText(page, TEXT_EDGE)).toBe(false);
  await expect.poll(() => cursor(page)).toBe("pointer");

  await page.evaluate(() => scrollTo(0, 0));
  expect(await isOverText(page, TEXT_EDGE)).toBe(true);
  await expect.poll(() => cursor(page)).toBe("");
});

test("マウスの移動が続けて届いた場合、最後の位置にカーソルを合わせること", async ({ page }) => {
  await openGarden(page);
  expect(await isOverText(page, TEXT_EDGE)).toBe(true);

  await moveMouseAtOnce(page, [TEXT_EDGE, SAND]);

  await expect.poll(() => cursor(page)).toBe("pointer");
});

test("マウスを砂の上に置いたまま拡大の面を開いた場合、カーソルを戻すこと", async ({ page }) => {
  await openGarden(page);
  await page.mouse.move(SAND.x, SAND.y);
  await expect.poll(() => cursor(page)).toBe("pointer");

  // constraint: ボタンの click はボタンにフォーカスを移してそこまでスクロールし、面の下の砂を外すので、面を直接開く
  await zoomButton(page).evaluate((button: HTMLButtonElement) =>
    document.querySelector<HTMLDialogElement>(`#${button.dataset["workZoomOpen"]}`)?.showModal(),
  );

  await expect(zoomDialog(page)).toBeVisible();
  await expect.poll(() => cursor(page)).toBe("");
});

test("アニメーションをオフにして開いた場合、池と砂を押しても絵が変わらないこと", async ({
  page,
}) => {
  await openGarden(page, "off");
  const sand = await picture(page, SAND);
  await page.mouse.click(SAND.x, SAND.y);
  await waitForPresentedFrames(page, 10);
  const sandDiff = await meanDiff(page, sand, await picture(page, SAND));
  await scrollToColophon(page);
  await waitForPresentedFrames(page, 3);
  const pond = await picture(page, POND);
  await page.mouse.click(POND.x, POND.y);
  await waitForPresentedFrames(page, 10);

  expect([sandDiff, await meanDiff(page, pond, await picture(page, POND))]).toStrictEqual([0, 0]);
});

test("Tab キーで操作した場合、庭の canvas にフォーカスが移らず、読み上げから隠れたままであること", async ({
  page,
}) => {
  await openGarden(page);
  const focused = new Set<string>();

  for (let i = 0; i < 30; i++) {
    await page.keyboard.press("Tab");
    focused.add(await page.evaluate(() => document.activeElement?.tagName ?? ""));
  }

  expect(focused).not.toContain("CANVAS");
  await expect(page.getByTestId("top-garden-scene")).toHaveAttribute("aria-hidden", "true");
});

test.describe("幅 375px のタッチの端末", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  /** プロフィールの本文より上の、石の右に見えている砂の点 */
  const TOUCH_SAND = { x: 320, y: 350 } as const;
  /** 巻末で、本文の外に見えている池の点 */
  const TOUCH_POND = { x: 200, y: 380 } as const;

  test("砂を押した場合、輪の模様が描かれること", async ({ page }) => {
    await page.clock.install();
    await openGarden(page);
    await pauseClock(page);
    await advance(page, 2);

    await page.touchscreen.tap(TOUCH_SAND.x, TOUCH_SAND.y);
    await advance(page, 40);
    const { sand } = await measureDraws(page, () => advance(page, 1));

    expect(sand.pixels).toBeGreaterThan(0);
  });

  test("巻末の池の上を指でなぞった場合、スクロールして、波紋が出ないこと", async ({ page }) => {
    await page.clock.install();
    await openGarden(page);
    await pauseClock(page);
    await scrollToColophon(page);
    await advance(page, 30);
    const before = await page.evaluate(() => scrollY);

    await swipe(page, TOUCH_POND, { x: TOUCH_POND.x, y: TOUCH_POND.y + 200 });
    await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(before - 50);
    await page.evaluate((y) => scrollTo(0, y), before);
    await advance(page, 5);
    const swiped = await measureDraws(page, () => advance(page, 1));
    expect(await page.evaluate(() => scrollY)).toBe(before);
    await page.touchscreen.tap(TOUCH_POND.x, TOUCH_POND.y);
    await advance(page, 5);
    const tapped = await measureDraws(page, () => advance(page, 1));

    expect(swiped.pond.calls).toBe(0);
    expect(tapped.pond.pixels).toBeGreaterThan(0);
  });

  test("砂の上から縦になぞった場合、スクロールして、押す操作にならないこと", async ({ page }) => {
    await openGarden(page);
    await page.evaluate(() => {
      document.documentElement.dataset["clicks"] = "0";
      addEventListener("click", () => {
        const root = document.documentElement;
        root.dataset["clicks"] = String(Number(root.dataset["clicks"]) + 1);
      });
    });
    const session = await page.context().newCDPSession(page);

    // constraint: Input.synthesizeScrollGesture は Linux の headless の Chromium でスクロールしないことがあるので、指の動きを 1 点ずつ送る(2026-12-27 に PR 708 の CI で確認)
    const { x, y } = TOUCH_SAND;
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i++) {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: y - i * 30 }],
      });
    }
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
    await expect(htmlElement(page)).toHaveAttribute("data-clicks", "0");
  });
});
