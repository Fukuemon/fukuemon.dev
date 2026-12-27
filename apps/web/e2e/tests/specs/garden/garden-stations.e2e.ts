import { expect, test, type Page } from "@playwright/test";

import {
  careerHeading,
  careerSummaries,
  gardenContent,
  htmlElement,
  mainCards,
  profileLinks,
  stations,
} from "../../selectors/garden";
import { AUTUMN_NOON } from "../../fixtures/garden-time";
import { PROFILE_ACTIVITIES } from "../../fixtures/profile";
import { present } from "../../fixtures/present";
import { canvasPng } from "../../widgets/actions/canvas-png";
import { isSingleColor } from "../../widgets/actions/is-single-color";
import { keepWebglFrame } from "../../widgets/actions/keep-webgl-frame";
import { meanDiff } from "../../widgets/actions/mean-diff";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { seenBefore } from "../../widgets/actions/seen-before";
import { waitForGardenCanvasWidth } from "../../widgets/waits/canvas-width";
import { waitForPresentedFrames } from "../../widgets/waits/presented-frames";

// constraint: SwiftShader は 1 フレームを描くのが遅く、カメラが止まるまで数秒かかるので、テストの時間の上限を 3 倍にする
test.beforeEach(() => test.slow());

/** 2 回目の訪問として庭を開く。`paused` が true のときはアニメーションをオフにし、それ以外は舞う物の無い夏の昼で開く */
const openGarden = async (
  page: Page,
  {
    paused = false,
    season = "summer",
    time = "day",
  }: {
    paused?: boolean;
    season?: "spring" | "summer" | "autumn" | "winter";
    time?: "morning" | "day" | "evening" | "night";
  } = {},
) => {
  await seenBefore(page);
  await presetSettings(
    page,
    paused ? { motion: "off", garden: "on", season, time } : { garden: "on", season, time },
  );
  await page.clock.setFixedTime(AUTUMN_NOON);
  await page.goto("/");
  await expect(htmlElement(page)).toHaveClass(/garden-ready/);
};

/** ふつうのページに戻ったかを、庭の要素と main のセクション数と本文の不透明度で返す */
const plainPage = async (page: Page) => ({
  stage: await page.getByTestId("top-garden-stage").isVisible(),
  cards: await mainCards(page).count(),
  contentOpacity: await gardenContent(page).evaluate((el) => getComputedStyle(el).opacity),
});

test.describe("トップの庭", () => {
  test.describe("幅 1440px", () => {
    test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });

    test("表示の設定で庭の表示をオフにした場合、ふつうのページが出て、フォーカスが設定に残り、本文の不透明度が戻ること", async ({
      page,
    }) => {
      await openGarden(page);
      await page.getByTestId("top-garden-settings-open").click();
      await page.getByTestId("site-settings-dialog-garden").click();
      await expect(page.getByTestId("top-garden-stage")).toBeHidden();
      await expect(page.getByTestId("top-garden-stations")).toBeHidden();
      await expect(page.getByTestId("site-settings-dialog-garden")).toBeFocused();
      await expect(page.getByTestId("site-settings-dialog-garden")).toHaveAttribute(
        "aria-checked",
        "false",
      );
      await expect(htmlElement(page)).not.toHaveClass(/stage-on/);
      await expect(mainCards(page)).toHaveCount(3);
      await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    });
  });

  test.describe("画面の幅の変更", () => {
    test.use({ viewport: { width: 700, height: 600 }, colorScheme: "light" });

    test("幅 700px で開いた庭を幅 1000px に広げた場合、幅 1000px で開いたときと同じ庭の絵に描き直されること", async ({
      page,
      browser,
    }) => {
      await keepWebglFrame(page);
      await openGarden(page);
      await waitForGardenCanvasWidth(page, 700);
      await waitForPresentedFrames(page, 2);

      await page.setViewportSize({ width: 1000, height: 700 });
      await waitForGardenCanvasWidth(page, 1000);
      await waitForPresentedFrames(page, 2);
      const widened = await canvasPng(page.getByTestId("top-garden-scene"));

      // constraint: 庭は描き続けるので、2 つのページを開いたままにすると SwiftShader では 2 枚目が開くまでに時間切れになる(2026-12-27 に Linux のコンテナで確認)
      await page.close();
      const fresh = await browser.newPage({
        viewport: { width: 1000, height: 700 },
        colorScheme: "light",
      });
      try {
        await keepWebglFrame(fresh);
        await openGarden(fresh);
        await waitForGardenCanvasWidth(fresh, 1000);
        await waitForPresentedFrames(fresh, 2);
        const opened = await canvasPng(fresh.getByTestId("top-garden-scene"));
        expect([
          await isSingleColor(fresh, widened),
          await isSingleColor(fresh, opened),
        ]).toStrictEqual([false, false]);
        expect(await meanDiff(fresh, widened, opened)).toBeLessThan(1);
      } finally {
        await fresh.close();
      }
    });
  });

  test.describe("幅 320px", () => {
    test.use({ viewport: { width: 320, height: 640 }, colorScheme: "light" });

    test("庭を開いた場合、3 つの文へ移るボタンが 44px 四方以上の大きさで 1 行に並び、ヘッダーが 1 段に収まること", async ({
      page,
    }) => {
      await openGarden(page, { paused: true });
      const boxes = await stations(page).evaluateAll((els) =>
        els.map((el) => {
          const b = el.getBoundingClientRect();
          const y = b.top + b.height / 2;
          const own = (x: number) => document.elementFromPoint(x, y) === el;
          return {
            top: b.top,
            width: b.width,
            height: b.height,
            left: b.left,
            right: b.right,
            edges: own(b.left + 2) && own(b.right - 2),
          };
        }),
      );
      const header = present(await page.getByTestId("site-header").boundingBox()).height;
      expect({
        rows: new Set(boxes.map((b) => Math.round(b.top))).size,
        small: boxes.filter((b) => b.width < 44 || b.height < 44 || !b.edges).length,
        inside: boxes.every((b) => b.left >= 0 && b.right <= 320),
        headerOneRow: header < 80,
      }).toStrictEqual({ rows: 1, small: 0, inside: true, headerOneRow: true });
    });

    test("プロフィールのアイコンのリンクが 44px 四方以上、活動のリンクが 44px 以上の高さ、経歴の行の summary が閉じても開いても 44px 以上の高さで映り、リンクの押せる範囲が重ならないこと", async ({
      page,
    }) => {
      await openGarden(page, { paused: true });
      const links = await profileLinks(page).evaluateAll((els) =>
        els.map((el) => {
          const b = el.getBoundingClientRect();
          return { left: b.left, right: b.right, width: b.width, height: b.height };
        }),
      );
      const activities = await page.getByTestId(/^top-garden-activity-\d+$/).evaluateAll((els) =>
        els.map((el) => {
          const b = el.getBoundingClientRect();
          return { top: b.top, bottom: b.bottom, height: b.height };
        }),
      );
      await page.getByTestId("top-garden-station-1").click();
      await expect(careerHeading(page)).toBeInViewport();
      await careerSummaries(page).last().click();
      const summaries: number[] = [];
      for (let i = 0; i < 4; i++) {
        const summary = careerSummaries(page).nth(i);
        summaries.push(present(await summary.boundingBox()).height);
        await summary.click();
        summaries.push(present(await summary.boundingBox()).height);
        await summary.click();
      }
      expect({
        links: links.length,
        smallLinks: links.filter((b) => b.width < 44 || b.height < 44).length,
        overlap: links.length === 2 && present(links[0]).right - present(links[1]).left > 0.5,
        activities: activities.length,
        smallActivities: activities.filter((b) => b.height < 44).length,
        activityOverlap: activities
          .slice(1)
          .some((b, i) => present(activities[i]).bottom - b.top > 0.5),
        summaries: summaries.length,
        smallSummaries: summaries.filter((h) => h < 44).length,
      }).toStrictEqual({
        links: 2,
        smallLinks: 0,
        overlap: false,
        activities: PROFILE_ACTIVITIES.length,
        smallActivities: 0,
        activityOverlap: false,
        summaries: 8,
        smallSummaries: 0,
      });
    });
  });

  test.describe("時間帯の字の色", () => {
    test.describe("ダークのテーマで昼の庭", () => {
      test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" });

      test("昼の庭を開いた場合、本文の字とリンクのアイコンが、ライトのテーマと同じ昼の場面の色で出ること", async ({
        page,
      }) => {
        await openGarden(page, { paused: true, season: "autumn", time: "day" });
        const title = await page
          .getByTestId("top-garden-title")
          .evaluate((el) => getComputedStyle(el).color);
        const links = await profileLinks(page).evaluateAll((els) =>
          els.map((el) => getComputedStyle(el).color),
        );
        expect({ title, links }).toStrictEqual({
          title: "rgb(28, 26, 25)",
          links: ["rgb(28, 26, 25)", "rgb(28, 26, 25)"],
        });
      });
    });

    test.describe("ライトのテーマで夜の庭", () => {
      test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });

      test("夜の庭を開いた場合、本文の字とリンクのアイコンが、夜の場面の明るい色で出ること", async ({
        page,
      }) => {
        await openGarden(page, { paused: true, season: "autumn", time: "night" });
        const title = await page
          .getByTestId("top-garden-title")
          .evaluate((el) => getComputedStyle(el).color);
        const links = await profileLinks(page).evaluateAll((els) =>
          els.map((el) => getComputedStyle(el).color),
        );
        expect({ title, links }).toStrictEqual({
          title: "rgb(244, 241, 234)",
          links: ["rgb(244, 241, 234)", "rgb(244, 241, 234)"],
        });
      });
    });
  });

  test.describe("描く途中の例外", () => {
    test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });

    test("初めての訪問で場面を描く途中で例外が出た場合、ふつうのページに戻り、本文の不透明度が 1 であること", async ({
      page,
    }) => {
      await page.addInitScript(() => {
        WebGL2RenderingContext.prototype.drawElements = () => {
          const root = document.documentElement;
          const introAtThrow = root.classList.contains("intro");
          // constraint: scene-ready が無いと 6 秒後にも同じ class が外れるので、例外を投げたタスクの終わりの状態を記録する
          queueMicrotask(() => {
            const content = document.querySelector("[data-garden-content]");
            root.dataset["firstThrow"] ??= JSON.stringify({
              introAtThrow,
              classesLeft: ["stage-on", "intro"].filter((name) => root.classList.contains(name)),
              contentOpacity: content && getComputedStyle(content).opacity,
            });
          });
          throw new Error("初回の描画の失敗");
        };
      });
      await page.clock.setFixedTime(AUTUMN_NOON);
      await page.goto("/");
      await expect(htmlElement(page)).toHaveAttribute(
        "data-first-throw",
        JSON.stringify({ introAtThrow: true, classesLeft: [], contentOpacity: "1" }),
      );
      await expect
        .poll(() => plainPage(page))
        .toStrictEqual({ stage: false, cards: 3, contentOpacity: "1" });
      await expect(htmlElement(page)).not.toHaveClass(/stage-on|intro/);
    });

    test("場面を描く途中で例外が出た場合、ふつうのページに戻り、本文の不透明度が 1 であること", async ({
      page,
    }) => {
      await seenBefore(page);
      await page.addInitScript(() => {
        WebGL2RenderingContext.prototype.drawElements = () => {
          throw new Error("描画の失敗");
        };
      });
      await page.clock.setFixedTime(AUTUMN_NOON);
      await page.goto("/");
      await expect
        .poll(() => plainPage(page))
        .toStrictEqual({ stage: false, cards: 3, contentOpacity: "1" });
      await expect(htmlElement(page)).not.toHaveClass(/stage-on/);
    });

    test("庭を開いた後に描く途中で例外が出た場合、ふつうのページに戻り、本文の不透明度が 1 であること", async ({
      page,
    }) => {
      const koi = page.waitForResponse(/\/_astro\/garden-koi\.adapter-.*\.js$/);
      await openGarden(page, { paused: true });
      // constraint: 鯉と砂のファイルが届くと 1 コマ描き直すので、描き終えてから描画を例外にする。先に例外にすると、ボタンを押す前にふつうのページに戻る
      await koi;
      await waitForPresentedFrames(page, 3);
      await page.evaluate(() => {
        WebGL2RenderingContext.prototype.drawElements = () => {
          throw new Error("再描画の失敗");
        };
      });
      await page.getByTestId("top-garden-station-1").click();
      await expect
        .poll(() => plainPage(page))
        .toStrictEqual({ stage: false, cards: 3, contentOpacity: "1" });
      await expect(htmlElement(page)).not.toHaveClass(/stage-on/);
    });
  });
});
