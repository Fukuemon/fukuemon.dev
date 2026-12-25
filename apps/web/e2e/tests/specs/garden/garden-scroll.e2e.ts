import { expect, test, type Page } from "@playwright/test";

import {
  careerBody,
  careerHeading,
  careerSummaries,
  gardenContent,
  htmlElement,
  openCareerParagraph,
  portfolioHeading,
  profileHeading,
  stations,
} from "../../selectors/garden";
import { present } from "../../fixtures/present";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { waitForPresentedFrames } from "../../widgets/waits/presented-frames";

// constraint: SwiftShader は場面の準備に数秒かかるので、テストの時間の上限を 3 倍にする
test.beforeEach(() => test.slow());
test.use({ viewport: { width: 1280, height: 720 } });

/** 舞う物の無い夏の昼で新しい庭を開き、場面の準備を待つ */
async function openScrollGarden(page: Page, motion: "on" | "off" = "on") {
  await presetSettings(page, { season: "summer", time: "day", motion });
  await page.goto("/?garden=scroll");
  await expect(htmlElement(page)).toHaveClass(/garden-ready/);
}

/** 見出しや段落を画面の中央へ寄せる */
async function scrollCenter(locator: ReturnType<Page["locator"]>) {
  // constraint: 経歴の見出しは広い画面で縦書きになり、block は横の向きを指すので、縦の位置は inline でも指定する
  await locator.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
}

/** 帯の現在位置が指定した番号だけ true であることを確かめる */
async function expectCurrentStation(page: Page, index: number) {
  for (const i of [0, 1, 2]) {
    await expect(page.getByTestId(`top-garden-station-${i}`)).toHaveAttribute(
      "aria-current",
      String(i === index),
    );
  }
}

/** 文と余白が掛からない、画面の右側の絵 */
async function sceneImage(page: Page): Promise<Buffer> {
  await waitForPresentedFrames(page);
  return page.screenshot({ clip: { x: 1100, y: 160, width: 160, height: 400 } });
}

/** 2 枚の PNG の RGB 差の平均（0〜255）を返す */
async function meanPixelDiff(page: Page, a: Buffer, b: Buffer): Promise<number> {
  return page.evaluate(
    async ({ left, right }) => {
      const decode = async (bytes: number[]) => {
        const bitmap = await createImageBitmap(
          new Blob([new Uint8Array(bytes)], { type: "image/png" }),
        );
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        ctx.drawImage(bitmap, 0, 0);
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const [da, db] = await Promise.all([decode(left), decode(right)]);
      if (!da || !db || da.length !== db.length) return 255;
      let sum = 0;
      let count = 0;
      for (let i = 0; i < da.length; i += 4) {
        sum +=
          Math.abs((da[i] ?? 0) - (db[i] ?? 0)) +
          Math.abs((da[i + 1] ?? 0) - (db[i + 1] ?? 0)) +
          Math.abs((da[i + 2] ?? 0) - (db[i + 2] ?? 0));
        count += 3;
      }
      return count > 0 ? sum / count : 0;
    },
    { left: [...a], right: [...b] },
  );
}

/** 庭の絵が落ち着くまで待ち、落ち着いた絵を返す */
async function waitForSceneSettled(page: Page, changedFrom?: Buffer): Promise<Buffer> {
  let last = await sceneImage(page);
  await expect
    .poll(async () => {
      const next = await sceneImage(page);
      const stepDiff = await meanPixelDiff(page, last, next);
      const moved = changedFrom ? (await meanPixelDiff(page, changedFrom, next)) > 8 : true;
      last = next;
      return moved && stepDiff < 1.5;
    })
    .toBe(true);
  return last;
}

/** 場所を移るボタンを押し、時計を進めて本文の切り替え直後（不透明度 0）で止める */
async function startFlightToCareer(page: Page) {
  await page.clock.install();
  await openScrollGarden(page);
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 500);
  await page.getByTestId("top-garden-station-1").click();
  await page.clock.runFor(200);
  await expectCurrentStation(page, 1);
  await expect(gardenContent(page)).toHaveCSS("opacity", "0");
}

test.describe("スクロールで進むトップの庭", () => {
  test("上から下までスクロールした場合、3 つの見出しが順に画面に入り、帯の現在位置と景色が変わること", async ({
    page,
  }) => {
    await openScrollGarden(page);
    await expect(htmlElement(page)).toHaveClass(/scroll-garden/);
    await expect(profileHeading(page)).toBeInViewport();
    await expectCurrentStation(page, 0);
    const start = await sceneImage(page);
    await scrollCenter(careerHeading(page));
    await expect(careerHeading(page)).toBeInViewport();
    await expectCurrentStation(page, 1);
    await scrollCenter(portfolioHeading(page));
    await expect(portfolioHeading(page)).toBeInViewport();
    await expectCurrentStation(page, 2);
    await page.getByTestId("top-garden-colophon").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("top-garden-colophon-articles")).toBeInViewport();
    await expectCurrentStation(page, 2);
    await expect.poll(async () => (await sceneImage(page)).equals(start)).toBe(false);
  });

  test("帯のボタンを押した場合、見出しが画面に入り、読み上げの通知が 1 回だけ書き換わり、スクロールでは書き換わらないこと", async ({
    page,
  }) => {
    await openScrollGarden(page);
    const live = page.getByTestId("top-garden-live");
    await live.evaluate((el) => {
      const log: string[] = [];
      Object.assign(window, { __liveLog: log });
      new MutationObserver((records) => {
        for (const record of records) {
          if (record.type === "characterData") {
            const text = record.target.textContent?.trim() ?? "";
            if (text) log.push(text);
          } else {
            for (const node of record.addedNodes) {
              const text = node.textContent?.trim() ?? "";
              if (text) log.push(text);
            }
          }
        }
      }).observe(el, { childList: true, characterData: true, subtree: true });
    });
    const readLog = () =>
      page.evaluate(() => {
        const value: unknown = Reflect.get(window, "__liveLog");
        return Array.isArray(value) ? value.map(String) : [];
      });

    await scrollCenter(careerHeading(page));
    await expectCurrentStation(page, 1);
    expect(await readLog()).toStrictEqual([]);

    await page.getByTestId("top-garden-station-2").click();
    await expect(portfolioHeading(page)).toBeInViewport();
    await expectCurrentStation(page, 2);
    await expect(live).toHaveText("ポートフォリオ");
    expect(await readLog()).toStrictEqual(["ポートフォリオ"]);
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    await waitForPresentedFrames(page);
    expect(await readLog()).toStrictEqual(["ポートフォリオ"]);

    await page.getByTestId("top-garden-station-0").click();
    await expect(profileHeading(page)).toBeInViewport();
    await expectCurrentStation(page, 0);
    await expect(live).toHaveText("プロフィール");
    expect(await readLog()).toStrictEqual(["ポートフォリオ", "プロフィール"]);
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    await waitForPresentedFrames(page);
    expect(await readLog()).toStrictEqual(["ポートフォリオ", "プロフィール"]);

    await page.getByTestId("top-garden-station-1").focus();
    await page.keyboard.press("Enter");
    await expect(careerHeading(page)).toBeInViewport();
    await expect(careerHeading(page)).toBeFocused();
    await expectCurrentStation(page, 1);
    await expect(live).toHaveText("経歴");
    expect(await readLog()).toStrictEqual(["ポートフォリオ", "プロフィール", "経歴"]);
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    await waitForPresentedFrames(page);
    expect(await readLog()).toStrictEqual(["ポートフォリオ", "プロフィール", "経歴"]);
  });

  test("巻末から「最初に戻る」と 3 つの場所のボタンを押した場合、それぞれの場所へ移動すること", async ({
    page,
  }) => {
    await openScrollGarden(page);
    const colophon = page.getByTestId("top-garden-colophon");
    const toTop = page.getByTestId("top-garden-colophon-top");
    const start = await waitForSceneSettled(page);

    await colophon.scrollIntoViewIfNeeded();
    await expect(toTop).toBeVisible();
    await expectCurrentStation(page, 2);
    const colophonScene = await waitForSceneSettled(page, start);
    await toTop.focus();
    await page.keyboard.press("Enter");
    await expect(profileHeading(page)).toBeInViewport();
    await expect(profileHeading(page)).toBeFocused();
    await expectCurrentStation(page, 0);
    await expect(page.getByTestId("top-garden-live")).toHaveText("プロフィール");
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    let currentScene = await waitForSceneSettled(page, colophonScene);

    for (const { index, heading, label } of [
      { index: 1, heading: careerHeading(page), label: "経歴" },
      { index: 2, heading: portfolioHeading(page), label: "ポートフォリオ" },
      { index: 0, heading: profileHeading(page), label: "プロフィール" },
    ]) {
      await colophon.scrollIntoViewIfNeeded();
      await expectCurrentStation(page, 2);
      const atColophon = await waitForSceneSettled(page, currentScene);
      await page.getByTestId(`top-garden-station-${index}`).click();
      await expect(heading).toBeInViewport();
      await expectCurrentStation(page, index);
      await expect(page.getByTestId("top-garden-live")).toHaveText(label);
      await expect(gardenContent(page)).toHaveCSS("opacity", "1");
      currentScene = await waitForSceneSettled(page, atColophon);
    }
  });

  test("移動の前半で先頭へ戻して中断した場合、本文の不透明度が戻り、帯の現在位置もプロフィールに戻ること", async ({
    page,
  }) => {
    await startFlightToCareer(page);

    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          window.addEventListener("scroll", () => resolve(), { once: true });
          window.scrollTo({ top: 0, behavior: "instant" });
        }),
    );
    await expect.poll(() => gardenContent(page).evaluate((el) => el.style.opacity)).toBe("");
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");

    await page.clock.runFor(2000);
    await expectCurrentStation(page, 0);
  });

  test("経歴へ移動した前半に経歴の中で 40px を超えてスクロールして中断した場合、帯の現在位置がプロフィールに戻らないこと", async ({
    page,
  }) => {
    await startFlightToCareer(page);

    await page.getByTestId("top-garden-station-0").evaluate((el) => {
      const history: string[] = [];
      Object.assign(window, { __station0History: history });
      new MutationObserver(() => {
        history.push(el.ariaCurrent ?? "");
      }).observe(el, { attributes: true, attributeFilter: ["aria-current"] });
    });

    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          window.addEventListener("scroll", () => resolve(), { once: true });
          window.scrollTo({ top: window.scrollY + 80, behavior: "instant" });
        }),
    );
    await expect.poll(() => gardenContent(page).evaluate((el) => el.style.opacity)).toBe("");

    await page.clock.runFor(2000);
    await expectCurrentStation(page, 1);
    const reverted = await page.evaluate(() => {
      const value: unknown = Reflect.get(window, "__station0History");
      return Array.isArray(value) && value.includes("true");
    });
    expect(reverted).toBe(false);
  });

  test("場所を移る途中で本文が薄い間も、本文が canvas より上に描かれること", async ({ page }) => {
    await startFlightToCareer(page);
    await page.clock.runFor(450);

    const opacity = await gardenContent(page).evaluate((el) =>
      Number.parseFloat(getComputedStyle(el).opacity),
    );
    expect(opacity).toBeGreaterThan(0.4);
    expect(opacity).toBeLessThan(0.95);

    const box = present(await careerHeading(page).boundingBox());
    const png = await page.screenshot({
      clip: {
        x: Math.floor(box.x),
        y: Math.floor(box.y),
        width: Math.ceil(box.width),
        height: Math.ceil(box.height),
      },
    });
    const darkPixels = await page.evaluate(
      async (bytes) => {
        const bitmap = await createImageBitmap(
          new Blob([new Uint8Array(bytes)], { type: "image/png" }),
        );
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return 0;
        ctx.drawImage(bitmap, 0, 0);
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        let count = 0;
        for (let i = 0; i < data.length; i += 4) {
          if ((data[i] ?? 255) < 140 && (data[i + 1] ?? 255) < 140 && (data[i + 2] ?? 255) < 140) {
            count++;
          }
        }
        return count;
      },
      [...png],
    );
    expect(darkPixels).toBeGreaterThan(50);
  });

  test("移動の途中でアニメーションをオフにした場合、本文の不透明度と景色がすぐ移動先へ切り替わること", async ({
    page,
  }) => {
    await startFlightToCareer(page);

    await page.getByTestId("top-garden-settings-open").click();
    await page.getByTestId("site-settings-dialog-motion").click();
    await page.clock.runFor(50);

    await expect(careerHeading(page)).toBeInViewport();
    await expectCurrentStation(page, 1);
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
  });

  test("移動の途中で WebGL のコンテキストを失った場合、本文の不透明度を戻してふつうのページに戻すこと", async ({
    page,
  }) => {
    await startFlightToCareer(page);

    await page.getByTestId("top-garden-scene").evaluate((canvas: HTMLCanvasElement) => {
      canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    });

    await expect(htmlElement(page)).not.toHaveClass(/stage-on|scroll-garden/);
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    await expect(careerHeading(page)).toBeInViewport();
  });

  for (const { width, height } of [
    { width: 1280, height: 720 },
    { width: 375, height: 812 },
  ]) {
    test(`幅 ${width}px で Tab を進めた場合、ヘッダー、本文、帯、歯車の順にフォーカスが移り、本文の要素がヘッダーと帯に重ならないこと`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await openScrollGarden(page, "off");
      const order: string[] = [];
      const overlaps: string[] = [];
      for (let step = 0; step < 40; step++) {
        await page.keyboard.press("Tab");
        const state = await page.evaluate(() => {
          const el = document.activeElement;
          if (!(el instanceof HTMLElement)) return null;
          const group = el.closest("[data-site-header]")
            ? "header"
            : el.closest("[data-garden-nav]")
              ? "nav"
              : el.closest("[data-top-footer]")
                ? "gear"
                : el.closest("[data-garden-content]")
                  ? "body"
                  : "other";
          const rect = el.getBoundingClientRect();
          const header = document.querySelector("[data-site-header]")?.getBoundingClientRect();
          const navButtons = [...document.querySelectorAll("[data-garden-nav] button")].map((b) =>
            b.getBoundingClientRect(),
          );
          const gear = document.querySelector("[data-top-footer] button")?.getBoundingClientRect();
          const bottomLimit = Math.min(
            ...navButtons.map((b) => b.top),
            gear ? gear.top : window.innerHeight,
          );
          return {
            group,
            testid: el.dataset["testid"] ?? el.tagName,
            topOverlap: group === "body" && header ? rect.top < header.bottom - 1 : false,
            bottomOverlap: group === "body" ? rect.bottom > bottomLimit + 1 : false,
          };
        });
        if (!state) break;
        if (order.at(-1) !== state.group) order.push(state.group);
        if (state.topOverlap || state.bottomOverlap) {
          overlaps.push(`${state.testid}(top:${state.topOverlap},bottom:${state.bottomOverlap})`);
        }
        if (state.group === "gear") break;
      }
      expect({ order, overlaps }).toStrictEqual({
        order: ["header", "body", "nav", "gear"],
        overlaps: [],
      });
    });
  }

  for (const { width, height } of [
    { width: 375, height: 812 },
    { width: 320, height: 640 },
  ]) {
    test(`幅 ${width}px で帯のボタンと歯車が左寄せで重ならず 44px 以上あり、設定の面が帯に隠れないこと`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await openScrollGarden(page, "off");
      const boxes = await stations(page).evaluateAll((els) =>
        els.map((el) => {
          const b = el.getBoundingClientRect();
          return { top: b.top, left: b.left, right: b.right, width: b.width, height: b.height };
        }),
      );
      const gear = present(await page.getByTestId("top-garden-settings-open").boundingBox());
      const first = present(boxes[0]);
      const last = present(boxes.at(-1));
      expect({
        rows: new Set(boxes.map((b) => Math.round(b.top))).size,
        leftAligned: first.left <= 12,
        smallButtons: boxes.filter((b) => b.width < 44 || b.height < 44).length,
        gearLargeEnough: gear.width >= 44 && gear.height >= 44,
        noOverlap: last.right <= gear.x,
        gearInside: gear.x + gear.width <= width,
      }).toStrictEqual({
        rows: 1,
        leftAligned: true,
        smallButtons: 0,
        gearLargeEnough: true,
        noOverlap: true,
        gearInside: true,
      });

      await page.getByTestId("top-garden-settings-open").click();
      const dialog = page.getByTestId("site-settings-dialog");
      await expect(dialog).toBeVisible();
      const dialogBox = present(await dialog.boundingBox());
      const navTop = Math.min(...boxes.map((b) => b.top));
      const hitDialog = await page.evaluate(
        ({ x, y }) => {
          const hit = document.elementFromPoint(x, y);
          return Boolean(hit?.closest("[data-site-settings]"));
        },
        { x: dialogBox.x + dialogBox.width / 2, y: dialogBox.y + dialogBox.height / 2 },
      );
      expect({ aboveNav: dialogBox.y + dialogBox.height <= navTop, hitDialog }).toStrictEqual({
        aboveNav: true,
        hitDialog: true,
      });
    });
  }

  test("広い画面でも帯が左寄せで表示されること", async ({ page }) => {
    await openScrollGarden(page, "off");
    const first = present(await page.getByTestId("top-garden-station-0").boundingBox());
    expect(first.x).toBeLessThan(64);
  });

  test("アニメーションがオフでスクロールした場合、近い場所が変わるまで景色は変わらず、変わると切り替わること", async ({
    page,
  }) => {
    await openScrollGarden(page, "off");
    const start = await sceneImage(page);
    await page.mouse.wheel(0, 120);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    expect((await sceneImage(page)).equals(start)).toBe(true);
    await scrollCenter(careerHeading(page));
    const career = await sceneImage(page);
    expect(career.equals(start)).toBe(false);
    const beforeY = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, 40);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(beforeY);
    expect((await sceneImage(page)).equals(career)).toBe(true);
  });

  test("アニメーションがオフで経歴を開閉した場合、スクロールしなくても余白を描き直すこと", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await openScrollGarden(page, "off");
    // constraint: Chromium は開閉の後に scrollY を動かして内容の位置を保つので、この調整を止めてスクロールの無い開閉にする(2026-12-25 に Playwright の Chromium で確認)
    await page.addStyleTag({ content: "html { overflow-anchor: none; }" });
    await page
      .getByTestId("top-garden-career")
      .evaluate((el) => el.scrollIntoView({ block: "center" }));
    const openSummary = careerSummaries(page).last();
    await openSummary.hover();
    await waitForPresentedFrames(page);
    const layout = async () => ({
      scrollY: await page.evaluate(() => window.scrollY),
      pageHeight: await page.evaluate(() => document.body.getBoundingClientRect().height),
    });
    const before = await layout();
    const bodyHeight = (await careerBody(page).boundingBox())?.height ?? 0;

    await openSummary.click();
    await expect
      .poll(async () => (await careerBody(page).boundingBox())?.height ?? 0)
      .toBeLessThan(bodyHeight);
    expect(await layout()).toStrictEqual(before);

    await waitForPresentedFrames(page);
    const afterToggle = await page.screenshot();
    await page.evaluate(() => window.dispatchEvent(new Event("scroll")));
    await waitForPresentedFrames(page);
    expect((await page.screenshot()).equals(afterToggle)).toBe(true);
  });

  test("経歴を読んでいる間に WebGL のコンテキストを失った場合、読んでいた段落を同じ高さに残し、フォーカスを保ってふつうのページに戻すこと", async ({
    page,
  }) => {
    await openScrollGarden(page);
    await scrollCenter(careerHeading(page));
    const item = page.getByTestId("top-garden-career-item-0");
    await item.focus();
    await scrollCenter(careerHeading(page));
    const before = await careerHeading(page).boundingBox();
    await page.getByTestId("top-garden-scene").evaluate((canvas: HTMLCanvasElement) => {
      canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    });
    await expect(htmlElement(page)).not.toHaveClass(/stage-on|scroll-garden/);
    await expect(careerHeading(page)).toBeInViewport();
    await expect(item).toBeFocused();
    const after = await careerHeading(page).boundingBox();
    expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThan(2);
  });

  for (const { condition, leaveGarden } of [
    {
      condition: "WebGL のコンテキストを失った",
      leaveGarden: (page: Page) =>
        page.getByTestId("top-garden-scene").evaluate((canvas: HTMLCanvasElement) => {
          canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
        }),
    },
    {
      condition: "設定で庭の表示をオフにした",
      leaveGarden: async (page: Page) => {
        await page.getByTestId("top-garden-settings-open").click();
        await page.getByTestId("site-settings-dialog-garden").click();
      },
    },
  ]) {
    test(`開いた経歴の段落を読んでいる間に${condition}場合、段落を同じ高さに残すこと`, async ({
      page,
    }) => {
      await openScrollGarden(page);
      const paragraph = openCareerParagraph(page);
      await paragraph.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
      const before = await paragraph.boundingBox();
      await leaveGarden(page);
      await expect(htmlElement(page)).not.toHaveClass(/stage-on|scroll-garden/);
      await expect(paragraph).toBeInViewport();
      const after = await paragraph.boundingBox();
      expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThan(2);
    });
  }

  test("記事の一覧を開いて戻った場合、読んでいた位置を表示すること", async ({ page }) => {
    await openScrollGarden(page);
    await page.getByTestId("top-garden-colophon-articles").scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.scrollY);
    await page.getByTestId("top-garden-colophon-articles").click();
    await expect(page).toHaveURL(/\/articles/);
    await page.goBack();
    await expect(htmlElement(page)).toHaveClass(/garden-ready/);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(before, -2);
  });

  test("ハイコントラストの場合、canvas を出さず、文を読めること", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await openScrollGarden(page);
    await expect(page.getByTestId("top-garden-scene")).toBeHidden();
    await expect(profileHeading(page)).toBeVisible();
  });

  for (const { width, height, size } of [
    { width: 1280, height: 720, size: "56px" },
    { width: 375, height: 812, size: "42px" },
    { width: 320, height: 640, size: "42px" },
  ]) {
    test(`幅 ${width}px で開いた場合、横スクロールが無く、名前が ${size} であること`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await openScrollGarden(page);
      await expect(profileHeading(page)).toHaveCSS("font-size", size);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    });
  }
});
