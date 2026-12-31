import { expect, test, type Locator } from "@playwright/test";

import { codeFrame, codeScroller, copyButton, copyFeedback } from "../../selectors/article-body";

const FRAMES = [
  ["ファイル名の帯のある", "article-pages.ts"],
  ["端末の帯のある", "web build"],
  ["帯のない", "untitledArticleHref"],
  ["行が長い", "--devOutput"],
] as const;

const scrollCode = (frame: Locator, position: "start" | "end") =>
  codeScroller(frame).evaluate((pre, to) => {
    pre.scrollLeft = to === "start" ? 0 : pre.scrollWidth;
  }, position);

// constraint: 長い行は pre の外にはみ出すので、pre で切った範囲の矩形で比べる
async function textUnderButton(frame: Locator): Promise<boolean> {
  return frame.evaluate((el) => {
    const button = el.querySelector(".copy button")?.getBoundingClientRect();
    const view = el.querySelector("pre")?.getBoundingClientRect();
    if (!button || !view) throw new Error("比べる要素が無い");
    for (const line of el.querySelectorAll(".ec-line .code")) {
      const range = document.createRange();
      range.selectNodeContents(line);
      for (const rect of range.getClientRects()) {
        const width =
          Math.min(rect.right, view.right, button.right) -
          Math.max(rect.left, view.left, button.left);
        const height = Math.min(rect.bottom, button.bottom) - Math.max(rect.top, button.top);
        if (width > 0 && height > 0) return true;
      }
    }
    return false;
  });
}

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

        await scrollCode(frame, "start");
        expect(await textUnderButton(frame)).toBe(false);
        await scrollCode(frame, "end");
        expect(await textUnderButton(frame)).toBe(false);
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
