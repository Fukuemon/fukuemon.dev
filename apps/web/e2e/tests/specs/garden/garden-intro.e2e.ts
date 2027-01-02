import { expect, test, type Page } from "@playwright/test";
import {
  gardenContent,
  htmlElement,
  inkLineLayers,
  inkSvg,
  mainLandmark,
  profileHeading,
} from "../../selectors/garden";
import { delayResponse } from "../../fixtures/delay-response";
import { present } from "../../fixtures/present";
import { canvasPng } from "../../widgets/actions/canvas-png";
import { isSingleColor } from "../../widgets/actions/is-single-color";
import { keepWebglFrame } from "../../widgets/actions/keep-webgl-frame";
import { meanDiff } from "../../widgets/actions/mean-diff";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { seenBefore } from "../../widgets/actions/seen-before";
import { waitForPresentedFrames } from "../../widgets/waits/presented-frames";
import type { Colors } from "./garden-intro-window";

// constraint: SwiftShader は 1 フレームを描くのが遅く、場面の準備に数秒かかるので、テストの時間の上限を 3 倍にする
test.beforeEach(() => test.slow());
// constraint: SwiftShader で描く量を減らすため、16:9 の小さい画面で開く。イントロの段の順と時刻は画面の大きさに依らない
test.use({ viewport: { width: 480, height: 270 }, colorScheme: "light" });

/**
 * 墨の絵と署名を挿入してから、色を差すまでの下限（ms）。apps/web の intro-timing.ts の INK_END（5600）から、
 * タイマーの誤差と、mark の時刻を ms に丸める誤差を見込んだ 10ms を引いた値である
 */
const INK_FLOOR = 5590;

/** 色を差し始めてから本文を出し始めるまでの下限（ms）。intro-timing.ts の INTRO.cards（2900）から丸め誤差 10ms を引いた値 */
const CARDS_FLOOR = 2890;

/** 色を差し始めてからイントロを終えるまで（intro-timing.ts の INTRO.done、4300ms）に、タイマーの遅れを見込んだ 500ms を足した値（ms） */
const AFTER_INTRO = 4_800;

const html = htmlElement;
const heading = (page: Page) => page.getByTestId("top-garden-title");
const skipButton = (page: Page) => page.getByTestId("top-garden-skip");
const stage = (page: Page) => page.getByTestId("top-garden-stage");
const scene = (page: Page) => page.getByTestId("top-garden-scene");
/** 場面のバンドル */
const BUNDLE = "**/_astro/garden-entry.adapter-*.js";
/** 墨の絵と署名のファイル */
const INK = "**/_astro/ink-gate-entry.adapter-*.js";

/** html の class が変わるたびに、変わった後の class と各 class が初めて付いた時刻を記録する */
const recordClasses = (page: Page) =>
  page.addInitScript(() => {
    const log: string[] = [];
    const times: Record<string, number> = {};
    window.__classes = log;
    window.__classTimes = times;
    new MutationObserver((records) => {
      const root = document.documentElement;
      if (!records.some((r) => r.target === root)) return;
      if (log.at(-1) !== root.className) log.push(root.className);
      const now = performance.now();
      for (const cls of root.className.split(" ")) {
        if (cls && times[cls] === undefined) times[cls] = now;
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] });
  });

/** performance の mark の名前と、その時刻（ms） */
const marks = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      performance.getEntriesByType("mark").map((m) => [m.name, Math.round(m.startTime)]),
    ),
  );

/** 庭の中の最後の状態で、本文が見え、指定したスクロール位置に落ち着いている */
const expectGardenEnd = async (page: Page, expectedScrollY = 0) => {
  await expect(html(page)).toHaveClass(/garden-ready/);
  await expect(html(page)).not.toHaveClass(/\bintro\b/);
  await expect(skipButton(page)).toBeHidden();
  await expect(page.getByTestId("top-garden-station-0")).toBeVisible();
  await expect(gardenContent(page)).toHaveCSS("opacity", "1");
  if (expectedScrollY === 0) {
    await expect(heading(page)).toBeInViewport();
  }
  expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(expectedScrollY);
};

/** 今の見出しの縦位置とスクロール位置と本文の不透明度を返す */
const headingState = (page: Page) =>
  heading(page).evaluate((el) => ({
    headingTop: Math.round(el.getBoundingClientRect().top),
    scrollY: Math.round(window.scrollY),
    opacity: getComputedStyle(document.querySelector("[data-garden-content]") ?? el).opacity,
  }));

/** カメラが動かずに最後の位置にあることを、見出しの位置、scrollY、本文の opacity、直後と数コマ後の絵の差で確かめる */
const expectCameraAtEnd = async (page: Page, expectedScrollY = 0) => {
  await expectGardenEnd(page, expectedScrollY);
  const first = await headingState(page);
  const firstPng = await canvasPng(scene(page));
  await waitForPresentedFrames(page, 4);
  const settled = await headingState(page);
  const settledPng = await canvasPng(scene(page));
  expect({
    headingMoved: Math.abs(first.headingTop - settled.headingTop),
    scrollY: settled.scrollY,
    opacity: settled.opacity,
    blank: [await isSingleColor(page, firstPng), await isSingleColor(page, settledPng)],
  }).toStrictEqual({
    headingMoved: 0,
    scrollY: expectedScrollY,
    opacity: "1",
    blank: [false, false],
  });
  expect(await meanDiff(page, firstPng, settledPng)).toBeLessThan(1);
};

test("初めての端末で開くと、墨の絵の後に色を差して門をくぐり、決めた長さより前には終えずにプロフィールの文の前で止まり、その間も h1 がアクセシビリティツリーにある", async ({
  page,
}) => {
  await recordClasses(page);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(html(page)).toHaveClass(/\bintro\b/);
  await expect(inkSvg(page)).toBeVisible();
  // constraint: 線の層に filter を掛けると、線が進むたびに描き直され、WebKit でフレームが長く止まる
  for (const layer of inkLineLayers(page)) await expect(layer).toHaveCSS("filter", "none");
  await expect(profileHeading(page)).toHaveCount(1);
  await expect(html(page)).toHaveClass(/\bintro\b/);
  await expect(html(page)).not.toHaveClass(/\bintro\b/);
  const states = await page.evaluate(() => window.__classes);
  const classTimes = await page.evaluate(() => window.__classTimes ?? {});
  const at = (cls: string) => states.findIndex((s) => s.split(" ").includes(cls));
  expect(states[0]?.split(" ")).toContain("intro");
  expect(at("enter")).toBeGreaterThan(0);
  expect(states[at("enter")]?.split(" ")).toContain("intro");
  expect(states[at("garden-ready")]?.split(" ")).toContain("intro");
  expect(states.at(-1)?.split(" ")).not.toContain("intro");
  const m = await marks(page);
  expect(present(m["garden-enter"]) - present(m["ink-ready"])).toBeGreaterThanOrEqual(INK_FLOOR);
  expect(present(classTimes["garden-ready"]) - present(m["garden-enter"])).toBeGreaterThanOrEqual(
    CARDS_FLOOR,
  );
  expect(present(m["garden-intro-done"]) - present(m["garden-enter"])).toBeGreaterThanOrEqual(4300);
  await expectGardenEnd(page);
});

test("同じ端末で 2 回目に開くと、イントロを出さず、カメラを動かさずにプロフィールの文を出す", async ({
  page,
}) => {
  await keepWebglFrame(page);
  await presetSettings(page, { season: "summer", time: "day" });
  await page.goto("/", { waitUntil: "commit" });
  await expect(html(page)).toHaveClass(/stage-on/);
  await page.goto("/");
  await expect(html(page)).toHaveClass(/garden-ready/);
  await expectCameraAtEnd(page);
  await expect(inkSvg(page)).toBeHidden();
  expect(await marks(page)).not.toHaveProperty("garden-enter");
});

test("動きを減らす設定で、表示の設定を保存せずに開くと、イントロも庭も出さず、ふつうのページを出す", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(html(page)).not.toHaveClass(/stage-on|intro/);
  await expect(stage(page)).toBeHidden();
  await expect(inkSvg(page)).toBeHidden();
  await expect(heading(page)).toBeVisible();
});

test.describe("イントロの途中", () => {
  /**
   * html に class `at` が付いた時点でページの中から操作を行い、直後の見出し位置、scrollY、本文の opacity、canvas の絵を記録する。
   */
  const jumpAt = (
    page: Page,
    at: "scene-ready" | "enter",
    how: "skip" | "Escape" | "Tab" | "scroll",
  ) =>
    page.addInitScript(
      ({ at, how }) => {
        new MutationObserver((_, observer) => {
          const root = document.documentElement;
          if (!root.classList.contains(at) || !root.classList.contains("intro")) return;
          observer.disconnect();
          if (how === "skip")
            document.querySelector<HTMLButtonElement>("[data-garden-skip]")?.click();
          else if (how === "scroll") {
            window.scrollTo({ top: 300, behavior: "instant" });
            window.dispatchEvent(new Event("scroll"));
          } else
            document.body.dispatchEvent(new KeyboardEvent("keydown", { key: how, bubbles: true }));
          const h1 = document.querySelector<HTMLElement>('[data-testid="top-garden-title"]');
          const content = document.querySelector<HTMLElement>("[data-garden-content]");
          const canvas = document.querySelector<HTMLCanvasElement>(
            '[data-testid="top-garden-scene"]',
          );
          if (!h1 || !content || !canvas) throw new Error("プロフィールの要素か canvas が無い");
          window.__jumped = {
            headingTop: Math.round(h1.getBoundingClientRect().top),
            scrollY: Math.round(window.scrollY),
            opacity: getComputedStyle(content).opacity,
            canvasPngBase64: canvas.toDataURL("image/png").split(",")[1] ?? "",
          };
        }).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] });
      },
      { at, how },
    );

  /** 操作直後の見出し位置、scrollY、本文の opacity、canvas の絵が、数コマ後に落ち着いた状態と同じことを確かめる */
  const expectJumped = async (page: Page, expectedScrollY = 0) => {
    await expect.poll(() => page.evaluate(() => window.__jumped)).toBeTruthy();
    const right = present(await page.evaluate(() => window.__jumped));
    const rightPng = Buffer.from(right.canvasPngBase64, "base64");
    expect({ opacity: right.opacity, scrollY: right.scrollY }).toStrictEqual({
      opacity: "1",
      scrollY: expectedScrollY,
    });
    await expectGardenEnd(page, expectedScrollY);
    await waitForPresentedFrames(page, 4);
    const settled = await headingState(page);
    const settledPng = await canvasPng(scene(page));
    expect({
      headingMoved: Math.abs(right.headingTop - settled.headingTop),
      scrollY: settled.scrollY,
      opacity: settled.opacity,
      blank: [await isSingleColor(page, rightPng), await isSingleColor(page, settledPng)],
    }).toStrictEqual({
      headingMoved: 0,
      scrollY: expectedScrollY,
      opacity: "1",
      blank: [false, false],
    });
    expect(await meanDiff(page, rightPng, settledPng)).toBeLessThan(1);
    await expect(html(page)).not.toHaveClass(/no-anim/);
    expect(await marks(page)).toHaveProperty("garden-intro-done");
  };

  test("「スキップ」を押すと、動かずに庭の中の最後の状態になり、フォーカスが h1 に移る", async ({
    page,
  }) => {
    await keepWebglFrame(page);
    await presetSettings(page, { season: "summer", time: "day" });
    await jumpAt(page, "scene-ready", "skip");
    await page.goto("/");
    await expectJumped(page);
    await expect(heading(page)).toBeFocused();
  });

  test("Tab を押すと、動かずに庭の中の最後の状態になる", async ({ page }) => {
    await keepWebglFrame(page);
    await presetSettings(page, { season: "summer", time: "day" });
    await jumpAt(page, "scene-ready", "Tab");
    await page.goto("/");
    await expectJumped(page);
  });

  test("Esc を押すと、動かずに庭の中の最後の状態になり、フォーカスを動かさない", async ({
    page,
  }) => {
    await keepWebglFrame(page);
    await presetSettings(page, { season: "summer", time: "day" });
    await jumpAt(page, "scene-ready", "Escape");
    await page.goto("/");
    await expectJumped(page);
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  });

  test("門をくぐる途中で Esc を押すと、動かずに庭の中の最後の状態になる", async ({ page }) => {
    await keepWebglFrame(page);
    await presetSettings(page, { season: "summer", time: "day" });
    await jumpAt(page, "enter", "Escape");
    await page.goto("/");
    await expectJumped(page);
  });

  test("イントロの途中でスクロールすると、動かずに庭の中の最後の状態になり、位置を変えずフォーカスを動かさない", async ({
    page,
  }) => {
    await keepWebglFrame(page);
    await presetSettings(page, { season: "summer", time: "day" });
    await jumpAt(page, "scene-ready", "scroll");
    await page.goto("/");
    await expectJumped(page, 300);
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  });
});

test.describe("「スキップ」の色と位置", () => {
  test.use({ colorScheme: "dark" });

  for (const [time, hour] of [
    ["day", 12],
    ["night", 22],
  ] as const) {
    test(`${time} の場面で、色を差す前はテーマの色で狭い画面の端から 0.5rem に出し、色を差し始めると 150ms かけて時間帯の色にする`, async ({
      page,
    }) => {
      await page.addInitScript((h) => {
        Date.prototype.getHours = () => h;
      }, hour);
      await page.addInitScript(() => {
        const log: NonNullable<Window["__skip"]> = {};
        window.__skip = log;
        const colors = (el: Element): Colors => {
          const s = getComputedStyle(el);
          return { bg: s.backgroundColor, border: s.borderTopColor, text: s.color };
        };
        new MutationObserver((_, observer) => {
          const root = document.documentElement;
          const el = document.querySelector("[data-garden-skip]");
          if (!el) return;
          if (
            root.classList.contains("scene-ready") &&
            !root.classList.contains("enter") &&
            !log.gaps
          ) {
            const r = el.getBoundingClientRect();
            log.gaps = [Math.round(innerWidth - r.right), Math.round(innerHeight - r.bottom)];
            log.beforeTint = colors(el);
            const paper = document.querySelector("[data-garden-stage]");
            if (!paper) throw new Error("庭の場面の要素が無い");
            log.paper = getComputedStyle(paper).backgroundColor;
          }
          if (!root.classList.contains("enter")) return;
          log.duration ??= getComputedStyle(el).transitionDuration;
          log.colorTransition ??=
            getComputedStyle(el).transitionProperty.includes("background-color");
          if (!root.classList.contains("garden-ready")) return;
          observer.disconnect();
          log.enter = colors(el);
        }).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] });
      });
      await page.goto("/");
      await expect(html(page)).toHaveAttribute("data-time", time);
      await expect(html(page)).not.toHaveClass(/\bintro\b/);
      await expectGardenEnd(page);
      const skip = await page.evaluate(() => window.__skip);
      const timeColors = await page.evaluate((t) => {
        const probe = document.body.appendChild(document.createElement("i"));
        const resolve = (name: string) => {
          probe.style.color = `var(--app-color-garden-${name}-${t})`;
          return getComputedStyle(probe).color;
        };
        const colors = { bg: resolve("mist"), border: resolve("edge"), text: resolve("ink") };
        probe.remove();
        return colors;
      }, time);
      expect({
        gaps: skip?.gaps,
        beforeTintIsPaper: skip?.beforeTint?.bg === skip?.paper,
        duration: skip?.duration,
        colorTransition: skip?.colorTransition,
        enter: skip?.enter,
      }).toStrictEqual({
        gaps: [8, 8],
        beforeTintIsPaper: true,
        duration: "0.15s",
        colorTransition: true,
        enter: timeColors,
      });
    });
  }
});

test.describe("イントロの間のフォーカス", () => {
  test("場面の準備の前に Tab を押しても、ヘッダーと本文にフォーカスが移らない", async ({
    page,
  }) => {
    await delayResponse(page, BUNDLE, 4000);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(html(page)).toHaveClass(/\bintro\b/);
    await expect(html(page)).not.toHaveClass(/scene-ready/);
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    await expect(html(page)).toHaveClass(/scene-ready/);
    expect(present((await marks(page))["garden-scene-ready"])).toBeGreaterThanOrEqual(4000);
  });

  test("本文は main のランドマークの中にあり、h1 が 1 つある", async ({ page }) => {
    await page.goto("/");
    await expect(mainLandmark(page)).toHaveCount(1);
    await expect(profileHeading(page)).toHaveCount(1);
  });
});

test.describe("場面の準備が遅いとき", () => {
  const delayBundle = (page: Page, ms: number) => delayResponse(page, BUNDLE, ms);

  test("準備ができるまでは、「スキップ」を出さず、Tab を受けない", async ({ page }) => {
    await delayBundle(page, 2000);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(html(page)).toHaveClass(/\bintro\b/);
    await expect(skipButton(page)).toBeHidden();
    await page.keyboard.press("Tab");
    await expect(html(page)).toHaveClass(/\bintro\b/);
    await expect(html(page)).not.toHaveClass(/scene-ready|garden-ready/);
    await expect(skipButton(page)).toBeVisible();
    expect(present((await marks(page))["garden-scene-ready"])).toBeGreaterThanOrEqual(2000);
  });

  test("色を差す前に、松の円の遷移を待たない", async ({ page }) => {
    await page.route("/", async (route) => {
      const res = await route.fetch();
      const body = (await res.text()).replace(
        "</head>",
        "<style>html.intro .ink-gate .ink-svg .pine{transition:opacity 700ms ease 20s!important}</style></head>",
      );
      await route.fulfill({ response: res, body });
    });
    await page.addInitScript(() => {
      new MutationObserver((_, observer) => {
        if (!document.documentElement.classList.contains("enter")) return;
        observer.disconnect();
        const tree = document.querySelector(".ink-gate .pine");
        if (!tree) throw new Error("松の絵が無い");
        const pine = tree.getAnimations().filter((a) => a.playState === "running").length;
        window.__pine = pine;
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] });
    });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(html(page)).toHaveClass(/\benter\b/);
    expect(await page.evaluate(() => window.__pine)).toBe(1);
  });

  test("HTML が遅く届いても、墨の線を描き終えてから色を差し始める", async ({ page }) => {
    await page.addInitScript(() => {
      new MutationObserver((_, observer) => {
        const root = document.documentElement;
        if (!root.classList.contains("enter")) return;
        observer.disconnect();
        const gate = document.querySelector(".ink-gate");
        if (!gate) throw new Error("門の絵が無い");
        const left = gate
          .getAnimations({ subtree: true })
          .filter(
            (a) =>
              a.playState === "running" &&
              a instanceof CSSTransition &&
              a.transitionProperty === "stroke-dashoffset",
          ).length;
        window.__inkLeft = left;
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] });
    });
    await delayResponse(page, "/", 1500);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(html(page)).toHaveClass(/\benter\b/);
    expect(await page.evaluate(() => window.__inkLeft)).toBe(0);
  });

  test("準備が遅くても、準備が終わり、墨の絵を描き終えてから色を差し始める", async ({ page }) => {
    await delayBundle(page, 2000);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(html(page)).toHaveClass(/\benter\b/);
    const m = await marks(page);
    expect({
      delayed: present(m["garden-scene-ready"]) >= 2000,
      afterReady: present(m["garden-enter"]) >= present(m["garden-scene-ready"]),
      afterInk: present(m["garden-enter"]) - present(m["ink-ready"]) >= INK_FLOOR,
    }).toStrictEqual({ delayed: true, afterReady: true, afterInk: true });
  });
});

test.describe("イントロの途中でふつうのページに戻る", () => {
  const INTRO_CLASSES = /\b(stage-on|intro|enter|scene-ready|garden-ready|no-anim)\b/;

  test("文が出てからカメラが止まるまでに表示の設定で庭の表示をオフにすると、ふつうのページに戻り、イントロの class が後から付かない", async ({
    page,
  }) => {
    await recordClasses(page);
    // constraint: 文が出てからカメラが止まるまでは短いので、garden-ready が付いた時点で、ページの中から押す
    await page.addInitScript(() => {
      new MutationObserver((_, observer) => {
        const root = document.documentElement;
        if (!root.classList.contains("garden-ready") || !root.classList.contains("intro")) return;
        observer.disconnect();
        document.querySelector<HTMLButtonElement>('[data-setting="garden"]')?.click();
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] });
    });
    await page.goto("/");
    await expect(html(page)).toHaveAttribute("data-garden", "off");
    const states = await page.evaluate(() => window.__classes);
    const left = states.findIndex((s) => !s.split(" ").includes("stage-on"));
    expect(states[left - 1]?.split(" ")).toContain("intro");
    await expect(stage(page)).toBeHidden();
    await page.waitForFunction((after) => {
      const enter = performance.getEntriesByName("garden-enter")[0];
      return enter !== undefined && performance.now() > enter.startTime + after;
    }, AFTER_INTRO);
    await expect(html(page)).not.toHaveClass(INTRO_CLASSES);
  });

  test("スキップして最後の状態を描く途中で例外が出ると、ふつうのページに戻り、イントロの class と本文の透過が残らない", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const proto = WebGL2RenderingContext.prototype;
      const draw = proto.drawElements;
      WebGL2RenderingContext.prototype.drawElements = function (...args) {
        if (document.documentElement.classList.contains("no-anim")) throw new Error("描画の失敗");
        return draw.apply(this, args);
      };
    });
    await page.addInitScript(() => {
      new MutationObserver((_, observer) => {
        if (!document.documentElement.classList.contains("scene-ready")) return;
        observer.disconnect();
        document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] });
    });
    await page.goto("/");
    await expect(stage(page)).toBeHidden();
    await expect(html(page)).not.toHaveClass(INTRO_CLASSES);
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    expect(await marks(page)).not.toHaveProperty("garden-intro-done");
  });

  test("門をくぐる途中で描く途中の例外が出ると、ふつうのページに戻り、イントロの class が残らない", async ({
    page,
  }) => {
    await recordClasses(page);
    await page.addInitScript(() => {
      const proto = WebGL2RenderingContext.prototype;
      const draw = proto.drawElements;
      WebGL2RenderingContext.prototype.drawElements = function (...args) {
        if (document.documentElement.classList.contains("enter")) throw new Error("描画の失敗");
        return draw.apply(this, args);
      };
    });
    await page.goto("/");
    await expect(stage(page)).toBeHidden();
    await expect(html(page)).not.toHaveClass(INTRO_CLASSES);
    await expect(heading(page)).toBeVisible();
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    const states = await page.evaluate(() => window.__classes);
    expect(states.some((s) => s.split(" ").includes("enter"))).toBe(true);
  });
});

test.describe("場面のバンドル", () => {
  test("場面のバンドルが届かないまま止まると、6 秒でふつうのページを出す", async ({ page }) => {
    await page.route(BUNDLE, () => {});
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(html(page)).toHaveClass(/stage-on/);
    await expect(html(page)).not.toHaveClass(/stage-on/);
    const at = await page.evaluate(() => performance.now());
    expect(at).toBeGreaterThanOrEqual(6000);
    await expect(stage(page)).toBeHidden();
    await expect(heading(page)).toBeVisible();
  });

  test("2 回目の訪問でも、場面のバンドルが届かないまま止まると、6 秒でふつうのページを出す", async ({
    page,
  }) => {
    await seenBefore(page);
    await page.route(BUNDLE, () => {});
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(html(page)).toHaveClass(/stage-on/);
    await expect(html(page)).not.toHaveClass(/stage-on/);
    expect(await page.evaluate(() => performance.now())).toBeGreaterThanOrEqual(6000);
    await expect(heading(page)).toBeVisible();
  });

  test("初めての訪問で場面のバンドルの読み込みに失敗すると、墨の絵を消してふつうのページを出す", async ({
    page,
  }) => {
    await page.route(BUNDLE, (route) => route.abort());
    await page.goto("/");
    await expect(html(page)).not.toHaveClass(/stage-on|intro/);
    await expect(inkSvg(page)).toBeHidden();
    await expect(heading(page)).toBeVisible();
  });
});

test.describe("墨の絵と署名のファイル", () => {
  test("トップの HTML に、墨の絵と署名の SVG を入れない", async ({ page }) => {
    const body = await (await page.request.get("/")).text();
    expect(body).not.toContain("ink-svg");
    expect(body).toMatch(/class="ink-gate[^"]*"[^>]*><\/div>/);
  });

  test("初めての訪問で読み込みに失敗すると、庭を止めてふつうのページを出す", async ({ page }) => {
    await page.route(INK, (route) => route.abort());
    await page.goto("/");
    await expect(html(page)).toHaveClass(/ink-failed/);
    await expect(html(page)).not.toHaveClass(/stage-on|intro/);
    await expect(inkSvg(page)).toBeHidden();
    await expect(heading(page)).toBeVisible();
  });

  test("初めての訪問で 404 の HTML が返っても、ふつうのページを出す", async ({ page }) => {
    await page.route(INK, (route) =>
      route.fulfill({ status: 404, contentType: "text/html", body: "<p>not found</p>" }),
    );
    await page.goto("/");
    await expect(html(page)).toHaveClass(/ink-failed/);
    await expect(html(page)).not.toHaveClass(/stage-on|intro/);
    await expect(heading(page)).toBeVisible();
  });

  test("初めての訪問で、挿入しないファイルが届くと、6 秒で庭を止めてふつうのページを出す", async ({
    page,
  }) => {
    await page.route(INK, (route) =>
      route.fulfill({ status: 200, contentType: "text/javascript", body: "" }),
    );
    await page.goto("/");
    await expect(html(page)).toHaveClass(/ink-failed/);
    await expect(html(page)).not.toHaveClass(/stage-on|intro/);
    expect(await page.evaluate(() => performance.now())).toBeGreaterThanOrEqual(6000);
    await expect(inkSvg(page)).toHaveCount(0);
    await expect(heading(page)).toBeVisible();
  });

  test("墨の絵と署名のファイルが 7 秒遅れて届いても、ふつうのページを出したままにする", async ({
    page,
  }) => {
    await delayResponse(page, INK, 7_000);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(html(page)).not.toHaveClass(/stage-on/);
    await expect(inkSvg(page)).toHaveCount(0);
    await expect(heading(page)).toBeVisible();
  });

  test("2 回目の訪問では、墨の絵と署名のファイルを読み込まない", async ({ page }) => {
    await seenBefore(page);
    const requested: string[] = [];
    page.on("request", (req) => {
      if (/ink-gate-entry/.test(req.url())) requested.push(req.url());
    });
    await page.goto("/");
    await expect(html(page)).toHaveClass(/garden-ready/);
    expect(requested).toStrictEqual([]);
  });
});
