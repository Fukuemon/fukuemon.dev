import { expect, test, type Page } from "@playwright/test";

import {
  careerBody,
  careerHeading,
  careerSummaries,
  gardenContent,
  htmlElement,
  inkSvg,
  openCareerParagraph,
  portfolioHeading,
  profileHeading,
  stations,
  stationsBar,
} from "../../selectors/garden";
import { articlesNavLink, playgroundNavLink, siteHeaderNavList } from "../../selectors/site-header";
import { present } from "../../fixtures/present";
import { meanDiff } from "../../widgets/actions/mean-diff";
import { pauseClock } from "../../widgets/actions/pause-clock";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { seenBefore } from "../../widgets/actions/seen-before";
import { waitForPresentedFrames } from "../../widgets/waits/presented-frames";

// constraint: SwiftShader は場面の準備に数秒かかるので、テストの時間の上限を 3 倍にする
test.beforeEach(() => test.slow());
test.use({ viewport: { width: 1280, height: 720 } });

/** 舞う物の無い夏の昼で、2 回目の訪問として新しい庭を開き、場面の準備を待つ */
async function openGarden(page: Page, motion: "on" | "off" = "on") {
  await seenBefore(page);
  await presetSettings(page, { season: "summer", time: "day", motion });
  await page.goto("/");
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

/** 場所を移るボタンを押し、時計を進めて本文の切り替え直後（不透明度 0）で止める */
async function startFlightToCareer(page: Page) {
  await page.clock.install();
  await openGarden(page);
  await pauseClock(page);
  await page.getByTestId("top-garden-station-1").click();
  await page.clock.runFor(200);
  await expectCurrentStation(page, 1);
  await expect(gardenContent(page)).toHaveCSS("opacity", "0");
}

/** 巻末までスクロールし、時計を 20 コマ（各 50ms）進めて巻末の絵に落ち着いたことを確かめる */
async function openSettledColophon(page: Page): Promise<Buffer> {
  await page.clock.install();
  await openGarden(page);
  await pauseClock(page);
  const start = await sceneImage(page);
  await page.getByTestId("top-garden-colophon").evaluate(
    (el) =>
      new Promise<void>((resolve) => {
        window.addEventListener("scroll", () => resolve(), { once: true });
        el.scrollIntoView({ block: "nearest", inline: "nearest" });
      }),
  );
  for (let i = 0; i < 20; i++) await page.clock.fastForward(50);
  const beforeCheck = await sceneImage(page);
  await page.clock.fastForward(50);
  const settled = await sceneImage(page);
  expect(await meanDiff(page, start, settled)).toBeGreaterThan(6);
  expect(await meanDiff(page, beforeCheck, settled)).toBeLessThan(1.125);
  return settled;
}

/** 移動開始後に時計を進めて着地と移動完了まで終わらせる */
async function completeFlight(page: Page) {
  await page.clock.fastForward(16);
  await page.clock.fastForward(150);
  await page.clock.fastForward(1100);
}

/** ポートフォリオからプロフィールへ移る動きを、中ほど（本文が移った後の 550ms）で止める */
async function startFlightFromPortfolioToProfile(page: Page) {
  await page.clock.install();
  await openGarden(page);
  await pauseClock(page);
  await page.getByTestId("top-garden-station-2").click();
  await completeFlight(page);
  await expectCurrentStation(page, 2);

  await page.getByTestId("top-garden-station-0").click();
  await page.clock.fastForward(16);
  await page.clock.fastForward(200);
  await page.clock.fastForward(350);
}

/** 利用者のスクロールとして指定の位置へ移り、scroll イベントが届くまで待つ。指定が無ければ経歴の先頭へ移る */
async function scrollByHand(page: Page, to?: number) {
  await page.evaluate(
    (y) =>
      new Promise<void>((resolve) => {
        const career = document.querySelector('[data-testid="top-garden-career"]');
        const careerTop = (career?.getBoundingClientRect().top ?? 0) + window.scrollY;
        window.addEventListener("scroll", () => resolve(), { once: true });
        window.scrollTo({ top: y ?? Math.max(0, Math.round(careerTop)), behavior: "instant" });
      }),
    to,
  );
}

/** 歯車の面でアニメーションをオフにして面を閉じ、時計を進める。面は撮影の範囲に重なるので閉じてから撮る */
async function turnMotionOff(page: Page) {
  await page.getByTestId("top-garden-settings-open").click();
  await page.getByTestId("site-settings-dialog-motion").click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("site-settings-dialog")).toBeHidden();
  await page.clock.runFor(50);
}

/** 読み上げ通知領域への追加文字列を MutationRecord ごとに記録する */
async function observeLiveLog(page: Page): Promise<() => Promise<string[]>> {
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
  return () =>
    page.evaluate(() => {
      const value: unknown = Reflect.get(window, "__liveLog");
      return Array.isArray(value) ? value.map(String) : [];
    });
}

test.describe("スクロールで進むトップの庭", () => {
  test("上から下までスクロールした場合、3 つの見出しが順に画面に入り、帯の現在位置と景色が変わること", async ({
    page,
  }) => {
    await openGarden(page);
    await expect(htmlElement(page)).toHaveClass(/stage-on/);
    await expect(profileHeading(page)).toBeInViewport();
    await expectCurrentStation(page, 0);
    const start = await sceneImage(page);
    await scrollCenter(careerHeading(page));
    await expect(careerHeading(page)).toBeInViewport();
    await expectCurrentStation(page, 1);
    await scrollCenter(portfolioHeading(page));
    await expect(portfolioHeading(page)).toBeInViewport();
    await expectCurrentStation(page, 2);
    await page.getByTestId("top-garden-colophon").evaluate(
      (el) =>
        new Promise<void>((resolve) => {
          window.addEventListener("scroll", () => resolve(), { once: true });
          el.scrollIntoView({ block: "nearest", inline: "nearest" });
        }),
    );
    await expect(page.getByTestId("top-garden-colophon-articles")).toBeInViewport();
    await expectCurrentStation(page, 2);
    await expect.poll(async () => (await sceneImage(page)).equals(start)).toBe(false);
  });

  test("帯のボタンを押した場合、見出しが画面に入り、読み上げの通知が 1 回だけ書き換わり、スクロールでは書き換わらないこと", async ({
    page,
  }) => {
    await openGarden(page);
    const live = page.getByTestId("top-garden-live");
    const readLog = await observeLiveLog(page);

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

  test("巻末から「最初に戻る」ボタンを押した場合、プロフィールへ移動すること", async ({ page }) => {
    const colophonScene = await openSettledColophon(page);
    const toTop = page.getByTestId("top-garden-colophon-top");
    await expect(toTop).toBeVisible();
    await expectCurrentStation(page, 2);

    await toTop.focus();
    await page.keyboard.press("Enter");
    await completeFlight(page);

    await expect(profileHeading(page)).toBeInViewport();
    await expect(profileHeading(page)).toBeFocused();
    await expectCurrentStation(page, 0);
    await expect(page.getByTestId("top-garden-live")).toHaveText("プロフィール");
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    expect(await meanDiff(page, colophonScene, await sceneImage(page))).toBeGreaterThan(6);
  });

  for (const { index, heading, label } of [
    { index: 1, heading: careerHeading, label: "経歴" },
    { index: 2, heading: portfolioHeading, label: "ポートフォリオ" },
    { index: 0, heading: profileHeading, label: "プロフィール" },
  ]) {
    test(`巻末から「${label}」ボタンを押した場合、${label}へ移動すること`, async ({ page }) => {
      const colophonScene = await openSettledColophon(page);
      await expectCurrentStation(page, 2);

      await page.getByTestId(`top-garden-station-${index}`).click();
      await completeFlight(page);

      await expect(heading(page)).toBeInViewport();
      await expectCurrentStation(page, index);
      await expect(page.getByTestId("top-garden-live")).toHaveText(label);
      await expect(gardenContent(page)).toHaveCSS("opacity", "1");
      expect(await meanDiff(page, colophonScene, await sceneImage(page))).toBeGreaterThan(6);
    });
  }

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
    await page.clock.fastForward(450);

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

    const beforeOff = await sceneImage(page);
    await turnMotionOff(page);
    const afterOff = await sceneImage(page);

    await expect(careerHeading(page)).toBeInViewport();
    await expectCurrentStation(page, 1);
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    expect(await meanDiff(page, beforeOff, afterOff)).toBeGreaterThan(6);
    await page.clock.runFor(2000);
    expect((await sceneImage(page)).equals(afterOff)).toBe(true);
  });

  test("移動の途中で WebGL のコンテキストを失った場合、本文の不透明度を戻してふつうのページに戻すこと", async ({
    page,
  }) => {
    await startFlightToCareer(page);

    await page.getByTestId("top-garden-scene").evaluate((canvas: HTMLCanvasElement) => {
      canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    });

    await expect(htmlElement(page)).not.toHaveClass(/stage-on/);
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    await expect(careerHeading(page)).toBeInViewport();
  });

  test("移動中に同じ場所のボタンを押した場合、読み上げが 1 回だけで移動をやり直さず、キーボード操作で見出しへフォーカスすること", async ({
    page,
  }) => {
    await page.clock.install();
    await openGarden(page);
    await pauseClock(page);
    const readLog = await observeLiveLog(page);

    await page.getByTestId("top-garden-station-1").click();
    await page.clock.fastForward(16);
    await page.getByTestId("top-garden-station-1").focus();
    await page.keyboard.press("Enter");
    await expect(careerHeading(page)).not.toBeFocused();

    await page.clock.fastForward(200);
    await expectCurrentStation(page, 1);
    await expect(gardenContent(page)).toHaveCSS("opacity", "0");
    await expect(careerHeading(page)).toBeFocused();
    expect(await readLog()).toStrictEqual(["経歴"]);

    await page.getByTestId("top-garden-station-1").focus();
    await page.keyboard.press("Enter");
    await expect(careerHeading(page)).toBeFocused();

    await page.clock.fastForward(550);
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    await page.clock.fastForward(400);
    expect(await readLog()).toStrictEqual(["経歴"]);

    await page.getByTestId("top-garden-station-1").click();
    await page.clock.fastForward(16);
    expect(await readLog()).toStrictEqual(["経歴", "経歴"]);
  });

  test("移動中に別の場所のボタンを押した場合、本文の濃さが 1 に戻らずに続き、最後の場所へ移動すること", async ({
    page,
  }) => {
    await page.clock.install();
    await openGarden(page);
    await pauseClock(page);
    const readLog = await observeLiveLog(page);

    await page.getByTestId("top-garden-station-1").click();
    await page.clock.fastForward(16);
    await page.clock.fastForward(60);
    const midOpacity = await gardenContent(page).evaluate((el) =>
      Number.parseFloat(getComputedStyle(el).opacity),
    );
    expect(midOpacity).toBeGreaterThan(0.2);
    expect(midOpacity).toBeLessThan(0.8);

    await page.getByTestId("top-garden-station-2").click();
    await page.clock.fastForward(16);
    const nextOpacity = await gardenContent(page).evaluate((el) =>
      Number.parseFloat(getComputedStyle(el).opacity),
    );
    expect(nextOpacity).toBeLessThan(0.8);

    await completeFlight(page);
    await expect(portfolioHeading(page)).toBeInViewport();
    await expectCurrentStation(page, 2);
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    expect(await readLog()).toStrictEqual(["ポートフォリオ"]);
  });

  test("押してから本文が移る前に WebGL のコンテキストを失った場合、押した場所の見出しが画面に入ってふつうのページに戻ること", async ({
    page,
  }) => {
    await page.clock.install();
    await openGarden(page);
    await pauseClock(page);

    await page.getByTestId("top-garden-station-2").focus();
    await page.keyboard.press("Enter");
    await page.clock.fastForward(16);
    await page.clock.fastForward(50);

    await page.getByTestId("top-garden-scene").evaluate((canvas: HTMLCanvasElement) => {
      canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    });

    await expect(htmlElement(page)).not.toHaveClass(/stage-on/);
    await expect(portfolioHeading(page)).toBeInViewport();
    await expect(portfolioHeading(page)).toBeFocused();
    await expect(page.getByTestId("top-garden-live")).toHaveText("ポートフォリオ");
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
  });

  test("前に知らせた場所をもう一度押し、本文が移る前に庭の表示をオフにした場合、見出しが画面に入って名前を知らせ、ふつうのページに戻ること", async ({
    page,
  }) => {
    await page.clock.install();
    await openGarden(page);
    await pauseClock(page);

    await page.getByTestId("top-garden-station-2").click();
    await completeFlight(page);
    await expect(page.getByTestId("top-garden-live")).toHaveText("ポートフォリオ");
    await scrollByHand(page, 0);
    for (let i = 0; i < 20; i++) await page.clock.fastForward(50);
    await expectCurrentStation(page, 0);

    await page.getByTestId("top-garden-station-2").click();
    await page.clock.fastForward(16);
    await page.clock.fastForward(50);

    await page.getByTestId("top-garden-settings-open").click();
    await page.getByTestId("site-settings-dialog-garden").click();

    await expect(htmlElement(page)).not.toHaveClass(/stage-on/);
    await expect(portfolioHeading(page)).toBeInViewport();
    await expect(page.getByTestId("top-garden-live")).toHaveText("ポートフォリオ");
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
  });

  test("移動の途中で移す処理が失敗し、WebGL のコンテキストを失った場合も、ふつうのページに戻ること", async ({
    page,
  }) => {
    await page.clock.install();
    await openGarden(page);
    await pauseClock(page);

    await page.getByTestId("top-garden-station-2").click();
    await page.clock.fastForward(16);
    await page.evaluate(() => {
      window.scrollTo = () => {
        throw new Error("移す処理の失敗");
      };
    });
    await page.getByTestId("top-garden-scene").evaluate((canvas: HTMLCanvasElement) => {
      canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    });

    await expect(htmlElement(page)).not.toHaveClass(/stage-on/);
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
  });

  test("移動中のスクロールで中断した直後にカメラの向きが 1 コマで切り替わらないこと", async ({
    page,
  }) => {
    await startFlightFromPortfolioToProfile(page);
    const beforeInterrupt = await sceneImage(page);

    await scrollByHand(page);
    await expect.poll(() => gardenContent(page).evaluate((el) => el.style.opacity)).toBe("");
    await page.clock.fastForward(16);
    const afterOneFrame = await sceneImage(page);

    for (let i = 0; i < 20; i++) await page.clock.fastForward(50);
    const settled = await sceneImage(page);

    const jumpInOneFrame = await meanDiff(page, beforeInterrupt, afterOneFrame);
    const totalChange = await meanDiff(page, beforeInterrupt, settled);
    const remainingAfterOneFrame = await meanDiff(page, afterOneFrame, settled);
    expect(totalChange).toBeGreaterThan(10);
    expect(remainingAfterOneFrame).toBeGreaterThan(5);
    expect(jumpInOneFrame).toBeLessThan(totalChange * 0.6);
    await expectCurrentStation(page, 1);
  });

  test("中断の後に向きの差が残る間に読んでいる場所のボタンを押した場合、景色が 1 コマで切り替わらずに移動すること", async ({
    page,
  }) => {
    await startFlightFromPortfolioToProfile(page);
    await scrollByHand(page);
    await page.clock.fastForward(16);
    const beforePress = await sceneImage(page);

    await page.getByTestId("top-garden-station-1").click();
    await page.clock.fastForward(16);
    const afterOneFrame = await sceneImage(page);
    await page.clock.fastForward(60);
    const midOpacity = await gardenContent(page).evaluate((el) => el.style.opacity);

    await completeFlight(page);
    const settled = await sceneImage(page);
    const totalChange = await meanDiff(page, beforePress, settled);
    expect(totalChange).toBeGreaterThan(10);
    expect(await meanDiff(page, beforePress, afterOneFrame)).toBeLessThan(totalChange * 0.6);
    expect(midOpacity).not.toBe("");
    await expectCurrentStation(page, 1);
    await expect(careerHeading(page)).toBeInViewport();
  });

  test("中断の後の追従の途中でアニメーションをオフにした場合、すぐに読んでいる場所の絵になること", async ({
    page,
  }) => {
    await startFlightFromPortfolioToProfile(page);
    await scrollByHand(page);
    await page.clock.fastForward(16);

    const beforeOff = await sceneImage(page);
    await turnMotionOff(page);
    const afterOff = await sceneImage(page);

    expect(await meanDiff(page, beforeOff, afterOff)).toBeGreaterThan(6);
    await page.clock.runFor(2000);
    expect((await sceneImage(page)).equals(afterOff)).toBe(true);
    await expectCurrentStation(page, 1);
  });

  for (const { width, height } of [
    { width: 1280, height: 720 },
    { width: 375, height: 812 },
  ]) {
    test(`幅 ${width}px で Tab を進めた場合、ヘッダー、本文、帯、歯車の順にフォーカスが移り、本文の要素がヘッダーと帯に重ならないこと`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await openGarden(page, "off");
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
    { width: 390, height: 844 },
    { width: 375, height: 812 },
    { width: 360, height: 780 },
    { width: 320, height: 640 },
  ]) {
    test(`幅 ${width}px で帯のボタンと歯車が左寄せで重ならず 44px 以上あり、設定の面が帯に隠れないこと`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await openGarden(page, "off");
      const boxes = await stations(page).evaluateAll((els) =>
        els.map((el) => {
          const b = el.getBoundingClientRect();
          return { top: b.top, left: b.left, right: b.right, width: b.width, height: b.height };
        }),
      );
      const gear = present(await page.getByTestId("top-garden-settings-open").boundingBox());
      const first = present(boxes[0]);
      const bar = present(await stationsBar(page).boundingBox());
      expect({
        rows: new Set(boxes.map((b) => Math.round(b.top))).size,
        leftAligned: first.left <= 12,
        smallButtons: boxes.filter((b) => b.width < 44 || b.height < 44).length,
        gearLargeEnough: gear.width >= 44 && gear.height >= 44,
        noOverlap: bar.x + bar.width <= gear.x,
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

  test("幅 390px の場合、帯の両端と項目の左右の余白がヘッダーのナビと同じであること", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openGarden(page, "off");
    const paddings = async (locators: ReturnType<Page["locator"]>[]) =>
      Promise.all(
        locators.map((locator) =>
          locator.evaluate((el) => {
            const s = getComputedStyle(el);
            return [s.paddingLeft, s.paddingRight];
          }),
        ),
      );
    const header = await paddings([
      siteHeaderNavList(page),
      articlesNavLink(page),
      playgroundNavLink(page),
    ]);
    const item = header[1];
    await expect
      .poll(() => paddings([stationsBar(page), ...[0, 1, 2].map((i) => stations(page).nth(i))]))
      .toStrictEqual([header[0], item, item, item]);
  });

  test("広い画面でも帯が左寄せで表示されること", async ({ page }) => {
    await openGarden(page, "off");
    const first = present(await page.getByTestId("top-garden-station-0").boundingBox());
    expect(first.x).toBeLessThan(64);
  });

  test("アニメーションがオフでスクロールした場合、近い場所が変わるまで景色は変わらず、変わると切り替わること", async ({
    page,
  }) => {
    await openGarden(page, "off");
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
    await openGarden(page, "off");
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
    await openGarden(page);
    await scrollCenter(careerHeading(page));
    const item = page.getByTestId("top-garden-career-item-0");
    await item.focus();
    await scrollCenter(careerHeading(page));
    const before = await careerHeading(page).boundingBox();
    await page.getByTestId("top-garden-scene").evaluate((canvas: HTMLCanvasElement) => {
      canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    });
    await expect(htmlElement(page)).not.toHaveClass(/stage-on/);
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
      await openGarden(page);
      const paragraph = openCareerParagraph(page);
      await paragraph.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
      const before = await paragraph.boundingBox();
      await leaveGarden(page);
      await expect(htmlElement(page)).not.toHaveClass(/stage-on/);
      await expect(paragraph).toBeInViewport();
      const after = await paragraph.boundingBox();
      expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThan(2);
    });
  }

  test("記事の一覧を開いて戻った場合、読んでいた位置を表示すること", async ({ page }) => {
    await openGarden(page);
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
    await openGarden(page);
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
      await openGarden(page);
      await expect(profileHeading(page)).toHaveCSS("font-size", size);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    });
  }
});

test.describe("新しい庭のイントロ", () => {
  /** 舞う物の無い夏の昼で、新しい庭を初めての訪問として開く */
  async function openFirstVisit(page: Page) {
    await presetSettings(page, { season: "summer", time: "day", motion: "on" });
    await page.goto("/", { waitUntil: "domcontentloaded" });
  }

  /** 場面の準備を終え、イントロの途中にある状態まで待つ */
  async function openMidIntro(page: Page) {
    await openFirstVisit(page);
    await expect(htmlElement(page)).toHaveClass(/scene-ready/);
    await expect(htmlElement(page)).toHaveClass(/\bintro\b/);
  }

  /** 時計を止めた、イントロの途中の状態にする。時刻を進めない限り、イントロは自然には終わらない */
  async function openPausedIntro(page: Page) {
    await page.clock.install();
    await openMidIntro(page);
    await pauseClock(page);
    await expect(htmlElement(page)).toHaveClass(/\bintro\b/);
  }

  /** html に class `cls` が付き、イントロの途中の時点で、ページの中から `selector` を押し、直後の class intro の有無を html の data-intro-after-press に残す */
  async function pressDuringIntro(page: Page, cls: string, selector: string) {
    await page.addInitScript(
      ([name, target]) => {
        new MutationObserver((_, observer) => {
          const root = document.documentElement;
          if (!root.classList.contains(name) || !root.classList.contains("intro")) return;
          observer.disconnect();
          document.querySelector<HTMLButtonElement>(target)?.click();
          root.dataset["introAfterPress"] = String(root.classList.contains("intro"));
        }).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] });
      },
      [cls, selector] as const,
    );
  }

  /** 色を差して門をくぐる動きを始めた回数 */
  const enterCount = (page: Page) =>
    page.evaluate(() => performance.getEntriesByName("garden-enter").length);

  for (const { width, height, inkWidth } of [
    { width: 1280, height: 800, inkWidth: 800 * 1.7778 },
    { width: 375, height: 812, inkWidth: 375 * 1.25 },
  ]) {
    test(`画面が ${width}x${height} の場合、墨の絵が画面より広い ${Math.round(inkWidth)}px であること`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      // constraint: 墨の絵はイントロの間しか表示されず、SwiftShader では測る前にイントロが終わることがあるので、時計を止める
      await page.clock.install();
      await openMidIntro(page);
      await pauseClock(page);
      await expect
        .poll(async () => (await inkSvg(page).boundingBox())?.width)
        .toBeCloseTo(inkWidth, 0);
    });
  }

  test("操作をしない場合、イントロを終えて先頭でプロフィールを表示すること", async ({ page }) => {
    await openFirstVisit(page);
    await expect(inkSvg(page)).toBeVisible();
    await expect(htmlElement(page)).not.toHaveClass(/\bintro\b/);
    await expect(htmlElement(page)).toHaveClass(/garden-ready/);
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    await expect(profileHeading(page)).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("イントロの途中でスクロールした場合、イントロを終え、位置を変えずに本文を表示すること", async ({
    page,
  }) => {
    await openPausedIntro(page);
    await scrollByHand(page, 300);
    await expect(htmlElement(page)).not.toHaveClass(/\bintro\b/);
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    await expect(profileHeading(page)).not.toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(300);
  });

  test("スキップを押した場合、すぐにイントロを終え、名前の見出しにフォーカスを移すこと", async ({
    page,
  }) => {
    await openPausedIntro(page);
    await page.getByTestId("top-garden-skip").click();
    await expect(htmlElement(page)).not.toHaveClass(/\bintro\b/);
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    await expect(profileHeading(page)).toBeFocused();
  });

  test("イントロの間は、巻末のリンクにフォーカスが移らないこと", async ({ page }) => {
    await openMidIntro(page);
    const link = page.getByTestId("top-garden-colophon-articles");
    await link.focus();
    await expect(link).not.toBeFocused();
    await expect(htmlElement(page)).toHaveClass(/\bintro\b/);
  });

  test("ハイコントラストの初めての訪問の場合、イントロを出さず、すぐに本文を表示すること", async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await openFirstVisit(page);
    await expect(htmlElement(page)).not.toHaveClass(/\bintro\b/);
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    await expect(profileHeading(page)).toBeVisible();
    await expect(htmlElement(page)).toHaveClass(/garden-ready/);
    expect(await enterCount(page)).toBe(0);
  });

  test("舞台が画面より高い場合、墨の絵の縦の中心が舞台の中心と合うこと", async ({ page }) => {
    await openPausedIntro(page);
    const stage = page.getByTestId("top-garden-stage");
    // constraint: Playwright の画面では 100lvh と 100dvh が同じなので、ツールバーのある画面の代わりに舞台の高さを直接変える
    await stage.evaluate((el: HTMLElement) => {
      el.style.blockSize = "900px";
    });
    const center = async (locator: ReturnType<Page["locator"]>) => {
      const { y, height } = present(await locator.boundingBox());
      return y + height / 2;
    };
    await expect
      .poll(async () => (await center(inkSvg(page))) - (await center(stage)))
      .toBeCloseTo(0, 0);
  });

  test("場面の準備の前にスクロールした場合、色を差さずに、位置を変えずに本文を表示すること", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      document.addEventListener(
        "DOMContentLoaded",
        () => {
          window.scrollTo({ top: 300, behavior: "instant" });
          const root = document.documentElement;
          root.dataset["readyAtScroll"] = String(root.classList.contains("scene-ready"));
        },
        { once: true },
      );
    });
    await openFirstVisit(page);
    await expect(htmlElement(page)).toHaveClass(/garden-ready/);
    await expect(htmlElement(page)).toHaveAttribute("data-ready-at-scroll", "false");
    await expect(htmlElement(page)).not.toHaveClass(/\bintro\b/);
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    expect(await page.evaluate(() => window.scrollY)).toBe(300);
    expect(await enterCount(page)).toBe(0);
  });

  test("本文が出てからイントロが終わるまでに帯のボタンを押した場合、すぐにイントロを終え、押した場所へ移ること", async ({
    page,
  }) => {
    await pressDuringIntro(page, "garden-ready", '[data-testid="top-garden-station-1"]');
    await openFirstVisit(page);
    await expect(htmlElement(page)).toHaveAttribute("data-intro-after-press", "false");
    await expectCurrentStation(page, 1);
    await expect(careerHeading(page)).toBeInViewport();
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  });

  test("イントロの途中でアニメーションをオフにした場合、色を差さずに、先頭で本文を表示すること", async ({
    page,
  }) => {
    await pressDuringIntro(page, "scene-ready", '[data-setting="motion"]');
    await openFirstVisit(page);
    await expect(htmlElement(page)).toHaveAttribute("data-intro-after-press", "false");
    await expect(htmlElement(page)).toHaveAttribute("data-motion", "off");
    await expect(htmlElement(page)).toHaveClass(/garden-ready/);
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(await enterCount(page)).toBe(0);
  });

  test("門をくぐる途中で WebGL のコンテキストを失った場合、ふつうのページに戻し、先頭で本文を表示すること", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      new MutationObserver((_, observer) => {
        const root = document.documentElement;
        if (!root.classList.contains("enter")) return;
        observer.disconnect();
        root.dataset["lostDuringEnter"] = String(root.classList.contains("intro"));
        document
          .querySelector<HTMLCanvasElement>('[data-testid="top-garden-scene"]')
          ?.getContext("webgl2")
          ?.getExtension("WEBGL_lose_context")
          ?.loseContext();
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] });
    });
    const introClasses = /\b(stage-on|intro|enter|scene-ready|garden-ready|no-anim)\b/;
    await page.clock.install();
    await openFirstVisit(page);
    await expect(htmlElement(page)).toHaveAttribute("data-lost-during-enter", "true");
    await expect(htmlElement(page)).not.toHaveClass(introClasses);
    await page.clock.fastForward(5000);
    await expect(htmlElement(page)).not.toHaveClass(introClasses);
    await expect(gardenContent(page)).toHaveCSS("opacity", "1");
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
});
