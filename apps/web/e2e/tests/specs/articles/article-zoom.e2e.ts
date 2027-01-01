import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import {
  diagramFile,
  diagramFileButton,
  inlineDiagram,
  inlineDiagramButton,
  inlineDiagramLink,
  inlineDiagramText,
  titledDiagramButton,
  linkedImage,
  linkedImageButtons,
  photoButton,
  zoomButtons,
  zoomClose,
  zoomDialog,
  zoomFocused,
  zoomImage,
  zoomInlineDiagram,
  zoomScroller,
  addedFigureButton,
  openInEditor,
  pageWithPane,
} from "../../selectors/article-zoom";
import { articlePane, codeOpen } from "../../selectors/article-body";
import { addFigureToArticle } from "../../fixtures/add-figure-to-article";

const ARTICLE = "/articles/article-elements/body-and-figure/";
const EMBED_ARTICLE = "/articles/article-elements/playground-sql/";

test.describe("記事の図と画像の拡大", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(ARTICLE);
  });

  test("埋め込みの図と画像のファイルの図と普通の画像にだけ、ボタンを出すこと", async ({ page }) => {
    await expect(zoomButtons(page)).toHaveCount(4);
    await expect(inlineDiagramButton(page)).toBeVisible();
    await expect(diagramFileButton(page)).toBeVisible();
    await expect(photoButton(page)).toBeVisible();
  });

  for (const key of ["Enter", " "]) {
    test(`ボタンを ${key === " " ? "Space" : key} で押して開き、Esc で閉じると、フォーカスがボタンに戻ること`, async ({
      page,
    }) => {
      await diagramFileButton(page).press(key);
      await expect(zoomImage(page)).toHaveAccessibleName("横に長い図の例");
      await expect(zoomFocused(page)).toHaveCount(1);
      await page.keyboard.press("Escape");
      await expect(zoomDialog(page)).toBeHidden();
      await expect(diagramFileButton(page)).toBeFocused();
    });
  }

  test("埋め込みの図を押して開き、閉じるボタンで閉じると、ページを送らずにフォーカスがボタンに移ること", async ({
    page,
  }) => {
    await inlineDiagram(page).scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => scrollY);
    await inlineDiagram(page).click();
    await expect(zoomInlineDiagram(page)).toBeVisible();
    await zoomClose(page).click();
    await expect(zoomDialog(page)).toBeHidden();
    await expect(inlineDiagramButton(page)).toBeFocused();
    expect(await page.evaluate(() => scrollY)).toBe(before);
  });

  test("画像を押して開き、面の外を押すと閉じること", async ({ page }) => {
    await diagramFile(page).click();
    await expect(zoomDialog(page)).toBeVisible();
    await page.mouse.click(2, 2);
    await expect(zoomDialog(page)).toBeHidden();
    await expect(diagramFileButton(page)).toBeFocused();
  });

  test("リンクを付けた画像を押すと、面を開かずにリンクの先へ移ること", async ({ page }) => {
    await expect(linkedImageButtons(page)).toHaveCount(0);
    await linkedImage(page).click();
    await expect(page).toHaveURL(/series-links/);
  });

  test("幅 390px で、画像のファイルの図が本来の幅で出て、横に送れること", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    expect((await diagramFileButton(page).boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await diagramFileButton(page).click();
    await expect.poll(async () => (await zoomImage(page).boundingBox())?.width).toBe(920);
    await zoomScroller(page).focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => zoomScroller(page).evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      ),
    ).toBe(false);
  });

  test("図の中の文字をドラッグで選ぶと、面を開かないこと", async ({ page }) => {
    const label = inlineDiagramText(page, "Expressive Code");
    await label.scrollIntoViewIfNeeded();
    const box = await label.boundingBox();
    if (!box) throw new Error("図の文字が出ていない");
    await page.mouse.move(box.x + 1, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(zoomDialog(page)).toBeHidden();
    expect(await page.evaluate(() => getSelection()?.toString())).not.toBe("");
  });

  test("図の中のリンクを押しても、面を開かないこと", async ({ page }) => {
    // constraint: 移った先では面の有無を確かめられないので、移動だけを止める
    await inlineDiagramLink(page).evaluate((link) =>
      link.addEventListener("click", (event) => event.preventDefault()),
    );
    await inlineDiagramLink(page).click();
    await expect(zoomDialog(page)).toBeHidden();
  });

  test("題を持つ図は、題をボタンと面の読み上げの名前にすること", async ({ page }) => {
    await titledDiagramButton(page).click();
    await expect(zoomScroller(page)).toHaveAccessibleName("公開までの流れ");
  });

  test("印刷では、ボタンを出さないこと", async ({ page }) => {
    await expect(zoomButtons(page)).toHaveCount(4);
    await page.emulateMedia({ media: "print" });
    await expect(zoomButtons(page)).toHaveCount(0);
  });

  for (const colorScheme of ["light", "dark"] as const) {
    test(`面の中の図の背景の色が、面の色と同じであること（${colorScheme}）`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await inlineDiagramButton(page).click();
      const colors = await zoomInlineDiagram(page).evaluate((svg) => {
        const probe = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        probe.style.fill = "var(--_bg)";
        svg.append(probe);
        const figure = getComputedStyle(probe).fill;
        probe.remove();
        let surface = svg.parentElement;
        while (surface && getComputedStyle(surface).backgroundColor === "rgba(0, 0, 0, 0)") {
          surface = surface.parentElement;
        }
        return { figure, surface: surface && getComputedStyle(surface).backgroundColor };
      });
      expect(colors.figure).toBe(colors.surface);
    });
  }

  for (const colorScheme of ["light", "dark"] as const) {
    test(`拡大の面を開いた状態の axe の違反が 0 件であること（${colorScheme}）`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await inlineDiagramButton(page).click();
      await expect(zoomDialog(page)).toBeVisible();
      const result = await new AxeBuilder({ page }).include("dialog[open]").analyze();
      expect(result.violations).toStrictEqual([]);
    });
  }

  test.describe("JavaScript が動かないとき", () => {
    test.use({ javaScriptEnabled: false });

    test("ボタンを出さないこと", async ({ page }) => {
      await expect(diagramFile(page)).toBeVisible();
      await expect(zoomButtons(page)).toHaveCount(0);
    });
  });
});

test.describe("「コード」のボタンがある記事の図の拡大", () => {
  test.use({ viewport: { width: 390, height: 800 } });

  test("面を開くと、「コード」のボタンより手前に出ること", async ({ page }) => {
    await addFigureToArticle(page, EMBED_ARTICLE);
    await page.goto(EMBED_ARTICLE);
    const box = await codeOpen(page).boundingBox();
    if (!box) throw new Error("「コード」のボタンが出ていない");
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await addedFigureButton(page).click();
    await expect(zoomDialog(page)).toBeVisible();
    const onTop = await page.evaluate(
      ({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest("dialog")),
      center,
    );
    expect(onTop).toBe(true);
  });
});

test.describe("「コード」の面を開いたままの図の拡大", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("Esc で拡大の面だけを閉じ、次の Esc で「コード」の面を閉じること", async ({ page }) => {
    await addFigureToArticle(page, EMBED_ARTICLE);
    await page.goto(EMBED_ARTICLE);
    await openInEditor(page).click();
    await expect(articlePane(page)).toBeVisible();
    await addedFigureButton(page).click();
    await expect(zoomDialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(zoomDialog(page)).toBeHidden();
    await expect(addedFigureButton(page)).toBeFocused();
    await expect(pageWithPane(page)).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(articlePane(page)).toBeHidden();
  });
});
