import { expect, test, type Page } from "@playwright/test";

import { canvasPng } from "../../widgets/actions/canvas-png";
import { isSingleColor } from "../../widgets/actions/is-single-color";
import { keepWebglFrame } from "../../widgets/actions/keep-webgl-frame";
import { meanDiff } from "../../widgets/actions/mean-diff";
import { settledCenterX } from "../../widgets/waits/settled-center-x";
import {
  careerSummaries,
  cardsLayer,
  currentCards,
  draggableCards,
  htmlElement,
  mainCards,
  navButtons,
  notCurrentCards,
  profileLinks,
  stations,
  styledCards,
} from "../../selectors/garden";

import { AUTUMN_NOON } from "../../fixtures/garden-time";
import { PROFILE_ACTIVITIES } from "../../fixtures/profile";
import { seenBefore } from "../../widgets/actions/seen-before";
import { present } from "../../fixtures/present";
import { presetSettings } from "../../widgets/actions/preset-settings";

// SwiftShader は 1 フレームを描くのが遅く、カメラが止まるまで数秒かかるので、テストの時間の上限を 3 倍にする
test.beforeEach(() => test.slow());

/**
 * 庭を開く。`paused` が true のときは、表示の設定でアニメーションをオフにして開く。
 * カメラは、オフにすると 1 フレームで行き先に着く。止めないと、SwiftShader の描画が遅いので、2 回の移動に単独でも 35〜46 秒かかり、ほかの spec と並べると、`expectAt` の 1 回の待ちの上限（config の expect の時間）を超える。
 * 移動の動き自体を確かめるテスト以外は、止めてから移る。
 * 止めないときは、舞う物の無い夏の昼で開く。舞う物があると、SwiftShader が描き続けてメインスレッドが空かず、クリックが時間の上限を超えるためである。
 */
const openGarden = async (page: Page, { paused = false } = {}) => {
  await seenBefore(page);
  await presetSettings(
    page,
    paused ? { motion: "off", garden: "on" } : { season: "summer", time: "day" },
  );
  await page.clock.setFixedTime(AUTUMN_NOON);
  await page.goto("/");
  await expect(htmlElement(page)).toHaveClass(/garden-ready/);
};

/** 文のセクションの id。apps/web の layout.ts の STATIONS と同じ順にする */
const CARD_IDS = ["profile", "career", "portfolio"] as const;

const card = (page: Page, id: string) => page.getByTestId(`top-garden-${id}`);

/** プロフィールの要素が和紙の枠から横にはみ出していないことを確かめる */
const expectProfileFitsInCard = async (page: Page) => {
  const { scrollWidth, clientWidth, overflowing } = await card(page, "profile").evaluate((el) => {
    const box = el.getBoundingClientRect();
    const overflowing = [...el.querySelectorAll("a, h1, p, img")].filter((child) => {
      const r = child.getBoundingClientRect();
      return r.left < box.left - 0.5 || r.right > box.right + 0.5;
    }).length;
    return { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, overflowing };
  });
  expect({ scrollOverflow: scrollWidth > clientWidth, overflowing }).toStrictEqual({
    scrollOverflow: false,
    overflowing: 0,
  });
};

/** 庭の中のボタンのうち、いちばん上のボタンの上端の y */
const navTop = async (page: Page) =>
  Math.min(
    ...(await navButtons(page).evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().top),
    )),
  );

/** カメラがその文の正面に来て、その文だけが見えている */
const expectAt = async (page: Page, id: string) => {
  await expect(notCurrentCards(page)).toHaveCount(2);
  await expect
    .poll(async () => {
      const x = await settledCenterX(card(page, id));
      return x !== null && x > 0.4 && x < 0.6;
    })
    .toBe(true);
  await expect(card(page, id)).toHaveCSS("opacity", "1");
};

test.describe("トップの庭", () => {
  test.describe("幅 1440px", () => {
    test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });

    test("2 つ目の文へ移るボタンを押した場合、カメラが動き、経歴の文だけが見え、見出しを読み上げに通知すること", async ({
      page,
    }) => {
      await openGarden(page);
      await page.getByTestId("top-garden-station-1").click();
      await expectAt(page, "career");
      await expect(page.getByTestId("top-garden-station-1")).toHaveAttribute(
        "aria-current",
        "true",
      );
      await expect(page.getByTestId("top-garden-live")).toHaveText("経歴");
    });

    test("右の矢印キーを押した場合、次の文へ移ること", async ({ page }) => {
      await openGarden(page, { paused: true });
      await page.keyboard.press("ArrowRight");
      await expectAt(page, "career");
      await page.keyboard.press("ArrowRight");
      await expectAt(page, "portfolio");
    });

    test("最初の文で左の矢印キーを押した場合、3 つ目の文へ回ること", async ({ page }) => {
      await openGarden(page, { paused: true });
      await page.keyboard.press("ArrowLeft");
      await expectAt(page, "portfolio");
    });

    test("プロフィールの見出しにフォーカスがある状態で右の矢印キーを押した場合、フォーカスが 2 つ目の文へ移るボタンに移ること", async ({
      page,
    }) => {
      await openGarden(page, { paused: true });
      await page.getByTestId("top-garden-title").focus();
      await page.keyboard.press("ArrowRight");
      await expectAt(page, "career");
      await expect(page.getByTestId("top-garden-station-1")).toBeFocused();
    });

    test("表示の設定で庭の表示をオフにした場合、ふつうのページが出て、フォーカスが設定に残り、セクションにインラインのスタイルが残らないこと", async ({
      page,
    }) => {
      await openGarden(page);
      await page.getByTestId("top-garden-station-1").click();
      await page.getByTestId("top-garden-settings-open").click();
      await page.getByTestId("site-settings-dialog-garden").click();
      await expect(page.getByTestId("top-garden-stage")).toBeHidden();
      await expect(page.getByTestId("top-garden-stations")).toBeHidden();
      await expect(page.getByTestId("site-settings-dialog-garden")).toBeFocused();
      await expect(page.getByTestId("site-settings-dialog-garden")).toHaveAttribute(
        "aria-checked",
        "false",
      );
      await expect(mainCards(page)).toHaveCount(3);
      await expect(styledCards(page)).toHaveCount(0);
      await expect(currentCards(page)).toHaveCount(0);
      await expect(draggableCards(page)).toHaveCount(0);
      await expect(htmlElement(page)).not.toHaveAttribute("style", /--scene-/);
    });

    test("プロフィールのセクションが和紙の枠から横にはみ出さず収まること", async ({ page }) => {
      await openGarden(page, { paused: true });
      await expectAt(page, "profile");
      await expectProfileFitsInCard(page);
    });

    // summary へのフォーカスやクリックで、ブラウザが文の層の入れ物をスクロールすると、文だけが立体の和紙からずれる
    test("文の層の入れ物をスクロールしようとした場合、スクロールせず、経歴の文の位置が変わらないこと", async ({
      page,
    }) => {
      await openGarden(page, { paused: true });
      await page.getByTestId("top-garden-station-1").click();
      await expectAt(page, "career");
      const before = present(await card(page, "career").boundingBox()).y;
      const scrolled = await cardsLayer(page).evaluate((el) => {
        el.scrollTop = 160;
        return el.scrollTop;
      });
      const after = present(await card(page, "career").boundingBox()).y;
      expect({ scrolled, moved: Math.round(after - before) }).toStrictEqual({
        scrolled: 0,
        moved: 0,
      });
    });
  });

  test.describe("幅 1280px、高さ 720px", () => {
    test.use({ viewport: { width: 1280, height: 720 }, colorScheme: "light" });

    // この画面では、経歴の和紙は、閉じても 1 行目を開いても、画面の高さで距離が決まる。掛け直さないと、詳細を開いて低くなった文が、閉じたときの距離のまま小さく映る
    test("経歴の 1 行目の詳細を開いた場合、和紙を掛け直し、閉じたときと同じ高さで映ること", async ({
      page,
    }) => {
      await openGarden(page, { paused: true });
      await page.getByTestId("top-garden-station-1").click();
      await expectAt(page, "career");
      await careerSummaries(page).last().click();
      await expect(careerSummaries(page).first()).toBeVisible();
      await expectAt(page, "career");
      const closed = present(await card(page, "career").boundingBox()).height;
      await careerSummaries(page).first().click();
      await expect
        .poll(
          async () =>
            Math.abs(present(await card(page, "career").boundingBox()).height - closed) < 3,
        )
        .toBe(true);
    });
  });

  test.describe("幅 390px", () => {
    test.use({ viewport: { width: 390, height: 844 }, colorScheme: "light" });

    test("3 つの文のどれへ移った場合も、和紙が画面の幅に収まり、ボタンが文に重ならないこと", async ({
      page,
    }) => {
      await openGarden(page, { paused: true });
      for (const [i, id] of CARD_IDS.entries()) {
        await page.getByTestId(`top-garden-station-${i}`).click();
        await expectAt(page, id);
        const paper = present(await card(page, id).boundingBox());
        expect(paper.x).toBeGreaterThanOrEqual(0);
        expect(paper.x + paper.width).toBeLessThanOrEqual(390);
        expect(paper.y + paper.height).toBeLessThanOrEqual(await navTop(page));
      }
    });

    // 和紙が伸びると、カメラが和紙を画面に収めようと引き、字と押せる範囲が小さく映る
    test("経歴の行の詳細を 1 つずつ開いた場合、開いた行のほかの行が隠れ、開いた行が 44px 以上の高さと 14px 以上の字で映り、和紙が画面の幅とボタンの上に収まること", async ({
      page,
    }) => {
      await openGarden(page, { paused: true });
      await page.getByTestId("top-garden-station-1").click();
      await expectAt(page, "career");
      await expect(careerSummaries(page)).toHaveCount(4);
      await careerSummaries(page).last().click();
      await expectAt(page, "career");
      const rows = [];
      for (let i = 0; i < 4; i++) {
        const summary = careerSummaries(page).nth(i);
        await summary.click();
        await expectAt(page, "career");
        const paper = present(await card(page, "career").boundingBox());
        const shown = present(await summary.boundingBox()).height;
        const laid = await summary.evaluate((el: HTMLElement) => el.offsetHeight);
        const top = await navTop(page);
        rows.push({
          shownRows: await careerSummaries(page).filter({ visible: true }).count(),
          tall: shown >= 44,
          text: (16 * shown) / laid >= 14,
          inside: paper.x >= 0 && paper.x + paper.width <= 390,
          aboveNav: paper.y + paper.height <= top,
        });
        await summary.click();
      }
      expect(rows).toStrictEqual(
        Array.from({ length: 4 }, () => ({
          shownRows: 1,
          tall: true,
          text: true,
          inside: true,
          aboveNav: true,
        })),
      );
    });
  });

  test.describe("画面の幅の変更", () => {
    test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });

    // 和紙の大きさを測り直さないと、カメラが前の幅の和紙の大きさで距離を決め、和紙が画面の幅より小さく見える
    test("幅 1440px で開いた庭を幅 390px にした場合、和紙が画面の幅に収まり、幅の 8 割以上になること", async ({
      page,
    }) => {
      await openGarden(page, { paused: true });
      await expectAt(page, "profile");
      await page.setViewportSize({ width: 390, height: 844 });
      await expectAt(page, "profile");
      const paper = present(await card(page, "profile").boundingBox());
      expect({
        inside: paper.x >= 0 && paper.x + paper.width <= 390,
        wide: paper.width >= 390 * 0.8,
      }).toStrictEqual({ inside: true, wide: true });
    });

    // 和紙と枝を掛け直さないと、広げた後も軸木と枝が狭い幅の文の大きさのまま残る。
    // 影と画素比が開いたときの縦横で決まるので、どちらも横長の幅で比べ、軸木と枝が出る和紙の上端の帯だけを比べる
    test("幅 700px で開いた庭を幅 1000px に広げた場合、和紙の上端の軸木と枝が、幅 1000px で開いたときと同じに描かれること", async ({
      page,
      browser,
    }) => {
      await page.setViewportSize({ width: 700, height: 600 });
      await keepWebglFrame(page);
      await openGarden(page, { paused: true });
      await expectAt(page, "profile");
      await page.setViewportSize({ width: 1000, height: 700 });
      await expectAt(page, "profile");
      const box = present(await card(page, "profile").boundingBox());
      const clip = {
        x: Math.max(0, box.x - 120),
        y: Math.max(0, box.y - 90),
        width: box.width + 240,
        height: 140,
      };
      const widened = await canvasPng(page.getByTestId("top-garden-scene"), clip);
      const fresh = await browser.newPage({
        viewport: { width: 1000, height: 700 },
        colorScheme: "light",
      });
      try {
        await keepWebglFrame(fresh);
        await openGarden(fresh, { paused: true });
        await expectAt(fresh, "profile");
        const opened = await canvasPng(fresh.getByTestId("top-garden-scene"), clip);
        const blank = [await isSingleColor(page, widened), await isSingleColor(page, opened)];
        expect(blank).toStrictEqual([false, false]);
        expect(await meanDiff(page, widened, opened)).toBeLessThan(3);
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
      await openGarden(page);
      // 隣のボタンに覆われずに押せるかを、左右の端から 2px 内側で確かめる（枠は隣と 1px 重なる）。当たり判定は座標を整数に丸めるので、端の 0.5px では隣に当たる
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

    // 幅 320px では和紙がいちばん小さく映るので、押せる範囲が 44px を下回りやすい
    test("プロフィールのアイコンのリンクが 44px 四方以上、活動のリンクが 44px 以上の高さ、経歴の行の summary が閉じても開いても 44px 以上の高さで映り、リンクの押せる範囲が重ならないこと", async ({
      page,
    }) => {
      await openGarden(page, { paused: true });
      await expectAt(page, "profile");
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
      await expectProfileFitsInCard(page);
      await page.getByTestId("top-garden-station-1").click();
      await expectAt(page, "career");
      await careerSummaries(page).last().click();
      await expectAt(page, "career");
      // 開いた行は和紙が伸びてカメラが引くので、閉じたときと開いたときの両方の高さを測る
      const summaries: number[] = [];
      for (let i = 0; i < 4; i++) {
        const summary = careerSummaries(page).nth(i);
        summaries.push(present(await summary.boundingBox()).height);
        await summary.click();
        await expectAt(page, "career");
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

  test.describe("幅 375px、高さ 667px", () => {
    test.use({ viewport: { width: 375, height: 667 }, colorScheme: "light" });

    // 和紙の距離が画面の高さで決まるとき、高い和紙は字が 14px より小さく映りやすい
    test("3 つの文のどれへ移った場合も、経歴の行を開いた場合も、和紙の字が 14px 以上で映ること", async ({
      page,
    }) => {
      await openGarden(page, { paused: true });
      const shown = async (id: string) => {
        const c = card(page, id);
        const box = present(await c.boundingBox());
        return (16 * box.width) / (await c.evaluate((el: HTMLElement) => el.offsetWidth));
      };
      const small: string[] = [];
      for (const [i, id] of CARD_IDS.entries()) {
        await page.getByTestId(`top-garden-station-${i}`).click();
        await expectAt(page, id);
        if ((await shown(id)) < 14) small.push(id);
      }
      await page.getByTestId("top-garden-station-1").click();
      await expectAt(page, "career");
      await careerSummaries(page).last().click();
      await expectAt(page, "career");
      for (let i = 0; i < 4; i++) {
        const summary = careerSummaries(page).nth(i);
        await summary.click();
        await expectAt(page, "career");
        if ((await shown("career")) < 14) small.push(`career-open${i + 1}`);
        await summary.click();
      }
      expect(small).toStrictEqual([]);
    });
  });

  test.describe("幅 375px、高さ 812px", () => {
    test.use({ viewport: { width: 375, height: 812 }, colorScheme: "light" });

    test("庭を開いた場合、3 つの文へ移るボタンが 1 行に並び、画面の幅に収まること", async ({
      page,
    }) => {
      await openGarden(page, { paused: true });
      await expect(stations(page)).toHaveCount(3);
      const boxes = await stations(page).evaluateAll((els) =>
        els.map((el) => {
          const b = el.getBoundingClientRect();
          return { top: b.top, left: b.left, right: b.right };
        }),
      );
      expect({
        rows: new Set(boxes.map((b) => Math.round(b.top))).size,
        inside: boxes.every((b) => b.left >= 0 && b.right <= 375),
      }).toStrictEqual({ rows: 1, inside: true });
    });
  });

  // 高さは、幅 375px、高さ 667px の iPhone の Safari の、ビューポートのおおよその高さである
  test.describe("幅 375px、高さ 548px", () => {
    test.use({ viewport: { width: 375, height: 548 }, colorScheme: "light" });

    test("3 つの文のどれへ移った場合も、3 つの文へ移るボタンが和紙の下の端に重ならないこと", async ({
      page,
    }) => {
      await openGarden(page, { paused: true });
      const overlap: Record<string, boolean> = {};
      for (const [i, id] of CARD_IDS.entries()) {
        await page.getByTestId(`top-garden-station-${i}`).click();
        await expectAt(page, id);
        const tops = await stations(page).evaluateAll((els) =>
          els.map((el) => el.getBoundingClientRect().top),
        );
        const paper = present(await card(page, id).boundingBox());
        overlap[id] = paper.y + paper.height > Math.min(...tops);
      }
      expect(overlap).toStrictEqual({
        profile: false,
        career: false,
        portfolio: false,
      });
    });
  });

  test.describe("ダークのテーマ", () => {
    test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" });

    // 和紙の字の色は時間帯の場面の色で、テーマのトークンが和紙の中に入らない
    test("昼の庭を開いた場合、和紙の字とリンクのアイコンが、ライトのテーマと同じ場面の色で出ること", async ({
      page,
    }) => {
      await openGarden(page);
      const title = await page
        .getByTestId("top-garden-title")
        .evaluate((el) => getComputedStyle(el).color);
      const links = await profileLinks(page).evaluateAll((els) =>
        els.map((el) => getComputedStyle(el).color),
      );
      expect({ title, links }).toStrictEqual({
        title: "rgb(26, 23, 20)",
        links: ["rgb(26, 23, 20)", "rgb(26, 23, 20)"],
      });
    });
  });

  /** ふつうのページに戻ったかを、庭の要素が見えるか、main の中のセクションの数、インラインのスタイルが残るセクションの数で返す */
  const plainPage = async (page: Page) => ({
    stage: await page.getByTestId("top-garden-stage").isVisible(),
    cards: await mainCards(page).count(),
    styled: await styledCards(page).count(),
  });

  test.describe("描く途中の例外", () => {
    test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });

    test("場面を描く途中で例外が出た場合、ふつうのページに戻り、セクションにインラインのスタイルが残らないこと", async ({
      page,
    }) => {
      await page.addInitScript(() => {
        WebGL2RenderingContext.prototype.drawElements = () => {
          throw new Error("描画の失敗");
        };
      });
      await page.clock.setFixedTime(AUTUMN_NOON);
      await page.goto("/");
      await expect.poll(() => plainPage(page)).toStrictEqual({ stage: false, cards: 3, styled: 0 });
    });

    test("幅 1440px から 390px に変えたときに和紙を掛け直す途中で例外が出た場合、ふつうのページに戻り、セクションにインラインのスタイルが残らないこと", async ({
      page,
    }) => {
      await openGarden(page);
      await page.evaluate(() => {
        Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
          configurable: true,
          get() {
            throw new Error("測る途中の失敗");
          },
        });
      });
      await page.setViewportSize({ width: 390, height: 844 });
      await expect.poll(() => plainPage(page)).toStrictEqual({ stage: false, cards: 3, styled: 0 });
    });

    test("経歴の詳細を開いたときに和紙を掛け直す途中で例外が出た場合、ふつうのページに戻り、セクションにインラインのスタイルが残らないこと", async ({
      page,
    }) => {
      await openGarden(page, { paused: true });
      await page.getByTestId("top-garden-station-1").click();
      await expectAt(page, "career");
      await careerSummaries(page).last().click();
      await expectAt(page, "career");
      await page.evaluate(() => {
        Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
          configurable: true,
          get() {
            throw new Error("測る途中の失敗");
          },
        });
      });
      await careerSummaries(page).first().click();
      await expect.poll(() => plainPage(page)).toStrictEqual({ stage: false, cards: 3, styled: 0 });
    });
  });
});
