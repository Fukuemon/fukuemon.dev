import { expect, test, type Locator, type Page } from "@playwright/test";

import { codeFrame, copyButton, copyFeedback } from "../../selectors/article-body";
import { htmlElement } from "../../selectors/garden";

const SURFACE_PROPERTIES = [
  "background-color",
  "border-top-width",
  "border-top-style",
  "border-top-color",
  "border-top-left-radius",
  "box-shadow",
  "color",
];

const readStyles = (target: Locator) =>
  target.evaluate((node, properties) => {
    const style = getComputedStyle(node);
    return Object.fromEntries(properties.map((name) => [name, style.getPropertyValue(name)]));
  }, SURFACE_PROPERTIES);

/** 色の値はテーマで変わるので、期待の値は、同じページに重なる面のトークンを当てた要素を描かせて読む。 */
const addSurfaceProbe = async (page: Page) => {
  await page.evaluate(() => {
    const probe = document.createElement("div");
    probe.dataset["testid"] = "surface-probe";
    probe.style.cssText =
      "background-color: var(--app-color-surface-raised); border: 1px solid var(--app-color-border-field); border-radius: var(--app-radius-control); box-shadow: var(--app-shadow-raised); color: var(--app-color-text)";
    document.body.append(probe);
  });
  return page.getByTestId("surface-probe");
};

// 吹き出しの位置は CSS で決まるので、ブラウザで描いて矩形を比べる
test.use({ viewport: { width: 1280, height: 900 } });

test.describe("記事のページ", () => {
  test.describe("コードブロックのコピーの吹き出し", () => {
    for (const [name, marker] of [
      ["ファイル名の帯のある", "article-pages.ts"],
      ["段落の直後の、ファイル名の帯のない", "untitledArticleHref"],
      ["見出しの直後の、ファイル名の帯のない", "headingFollowedHref"],
    ] as const) {
      test(`${name}コードブロックのコピーのボタンを押した場合、吹き出しが 1 行目の字とボタンと直前のブロックに重ならないこと`, async ({
        page,
        context,
      }) => {
        await context.grantPermissions(["clipboard-write"]);
        await page.goto("/articles/article-elements/body-and-figure/");

        const frame = codeFrame(page, marker);
        await frame.scrollIntoViewIfNeeded();
        await frame.hover();
        await copyButton(frame).click();
        await expect(copyFeedback(frame)).toBeVisible();

        // 矩形は吹き出しが消え始めても変わらないので、1 回の評価で、消える前にまとめて読む
        const overlaps = await frame.evaluate((el) => {
          const found = (node: Element | null): Element => {
            if (!node) throw new Error("比べる要素が無い");
            return node;
          };
          const feedback = found(el.querySelector(".feedback")).getBoundingClientRect();
          const button = found(el.querySelector(".copy button")).getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(found(el.querySelector(".ec-line .code")));
          const firstLine = range.getBoundingClientRect();
          const previous = found(el.previousElementSibling).getBoundingClientRect();
          const intersects = (a: DOMRect, b: DOMRect) =>
            a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
          return {
            firstLine: intersects(feedback, firstLine),
            button: intersects(feedback, button),
            previousBlock: intersects(feedback, previous),
          };
        });

        expect(overlaps).toStrictEqual({ firstLine: false, button: false, previousBlock: false });
      });
    }

    test.describe("ライトのテーマ", () => {
      test.use({ colorScheme: "light" });

      test("ファイル名の帯のあるコードブロックのコピーのボタンを押した場合、吹き出しが重なる面の背景と枠と影と角丸で出ること", async ({
        page,
        context,
      }) => {
        await context.grantPermissions(["clipboard-write"]);
        await page.goto("/articles/article-elements/body-and-figure/");

        const frame = codeFrame(page, "article-pages.ts");
        await frame.hover();
        await copyButton(frame).click();
        await expect(copyFeedback(frame)).toBeVisible();

        const actual = await readStyles(copyFeedback(frame));
        const expected = await readStyles(await addSurfaceProbe(page));
        expect(actual).toStrictEqual(expected);
      });
    });

    test.describe("ダークのテーマ", () => {
      test.use({ colorScheme: "dark" });

      test("ファイル名の帯のないコードブロックのコピーのボタンを押した場合、吹き出しが重なる面の見た目で出て、本文の地と違う色になること", async ({
        page,
        context,
      }) => {
        await context.grantPermissions(["clipboard-write"]);
        await page.goto("/articles/article-elements/body-and-figure/");

        const frame = codeFrame(page, "untitledArticleHref");
        await frame.hover();
        await copyButton(frame).click();
        await expect(copyFeedback(frame)).toBeVisible();

        const actual = await readStyles(copyFeedback(frame));
        const probe = await addSurfaceProbe(page);
        const expected = await readStyles(probe);
        expect(actual).toStrictEqual(expected);
        await expect(htmlElement(page)).toHaveCSS("color-scheme", "dark");

        await probe.evaluate((node) => {
          node.style.backgroundColor = "var(--app-color-surface)";
        });
        const surface = await readStyles(probe);
        expect(actual["background-color"]).not.toBe(surface["background-color"]);
      });
    });
  });
});
