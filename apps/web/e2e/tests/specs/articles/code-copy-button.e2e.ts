import { expect, test, type Locator } from "@playwright/test";

import { codeFrame, copyButton, copyFeedback } from "../../selectors/article-body";

const FRAMES = [
  ["ファイル名の帯のある", "article-pages.ts"],
  ["端末の帯のある", "web build"],
  ["帯のない", "untitledArticleHref"],
  ["行が長い", "--devOutput"],
] as const;

// constraint: 長い行は pre の外にはみ出すので、pre で切った範囲の矩形で比べる
const textUnderButton = (frame: Locator, scroll: "start" | "end") =>
  frame.evaluate((el, position) => {
    const found = (selector: string): Element => {
      const node = el.querySelector(selector);
      if (!node) throw new Error("比べる要素が無い");
      return node;
    };
    const pre = found("pre");
    pre.scrollLeft = position === "start" ? 0 : pre.scrollWidth;
    const button = found(".copy button").getBoundingClientRect();
    const view = pre.getBoundingClientRect();
    return [...el.querySelectorAll(".ec-line .code")].some((line) => {
      const range = document.createRange();
      range.selectNodeContents(line);
      return [...range.getClientRects()].some(
        (rect) =>
          Math.max(rect.left, view.left) < Math.min(rect.right, button.right) &&
          Math.min(rect.right, view.right) > button.left &&
          rect.top < button.bottom &&
          rect.bottom > button.top,
      );
    });
  }, scroll);

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test.describe("記事のページ", () => {
  test.describe("触る端末のコードブロックのコピーのボタン", () => {
    test.beforeEach(async ({ page }) => {
      await page.goto("/articles/article-elements/body-and-figure/");
    });

    for (const [name, marker] of FRAMES) {
      test(`${name}コードブロックを表示した場合、横に送る前と右の端でコードの文字がボタンに重ならないこと`, async ({
        page,
      }) => {
        const frame = codeFrame(page, marker);
        await frame.scrollIntoViewIfNeeded();

        expect(await textUnderButton(frame, "start")).toBe(false);
        expect(await textUnderButton(frame, "end")).toBe(false);
      });

      test(`${name}コードブロックのコピーのボタンを押した場合、44px 四方以上の範囲で押せて、吹き出しが枠の中に出ること`, async ({
        page,
        context,
      }) => {
        await context.grantPermissions(["clipboard-write"]);
        const frame = codeFrame(page, marker);
        const button = copyButton(frame);
        await button.scrollIntoViewIfNeeded();
        const size = await button.boundingBox();

        await button.tap();
        await expect(copyFeedback(frame)).toBeVisible();

        const outside = await frame.evaluate((el) => {
          const feedback = el.querySelector(".feedback")?.getBoundingClientRect();
          if (!feedback) throw new Error("吹き出しが無い");
          const box = el.getBoundingClientRect();
          return (
            feedback.top < box.top ||
            feedback.bottom > box.bottom ||
            feedback.left < box.left ||
            feedback.right > box.right
          );
        });
        expect(size?.width).toBeGreaterThanOrEqual(44);
        expect(size?.height).toBeGreaterThanOrEqual(44);
        expect(outside).toBe(false);
      });
    }

    for (const [name, marker, kind, longTitle] of [
      ["ファイル名の帯", "article-pages.ts", "改行できる", "very-long-file-name-".repeat(5)],
      ["ファイル名の帯", "article-pages.ts", "改行できない", "a_b".repeat(40)],
      ["端末の帯", "web build", "改行できる", "very-long-file-name-".repeat(5)],
      ["端末の帯", "web build", "改行できない", "a_b".repeat(40)],
    ] as const) {
      test(`${name}の題が${kind}長い文字列の場合、題がボタンに重ならないこと`, async ({ page }) => {
        const frame = codeFrame(page, marker);
        await frame.scrollIntoViewIfNeeded();

        const overlaps = await frame.evaluate((el, text) => {
          const title = el.querySelector(".header .title");
          const button = el.querySelector(".copy button")?.getBoundingClientRect();
          if (!title || !button) throw new Error("比べる要素が無い");
          title.textContent = text;
          // constraint: 題が切られないと、字は題の箱の外にも出る
          const range = document.createRange();
          range.selectNodeContents(title);
          const clipped = getComputedStyle(title).overflow === "hidden";
          const drawn = (clipped ? title : range).getBoundingClientRect();
          return drawn.right > button.left && drawn.left < button.right;
        }, longTitle);

        expect(overlaps).toBe(false);
      });
    }
  });
});
