import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { check } from "@fukuemon/e2e/caption";
import { codeBlocks } from "../../selectors/article-body";
import { listRowTitle, seriesPosition } from "../../selectors/article-list";
import { presetTheme } from "../../widgets/actions/preset-theme";

const SERIES_ARTICLE = "/articles/article-elements/playground-node";
const SERIES_ARTICLE_ID = "article-elements-playground-node";
const SERIES_NAME = "このサイトの記事で使われる構成要素";

const rows = (page: Page) => page.getByTestId(/^article-list-open-/);

async function violationIds(page: Page) {
  // constraint: コードの枠は、横に収まらないと分かった後にキーボードの対象になるので、それを待ってから調べる
  await expect
    .poll(() =>
      codeBlocks(page).evaluateAll(
        (blocks) =>
          blocks.filter((b) => b.scrollWidth > b.clientWidth && !b.hasAttribute("tabindex")).length,
      ),
    )
    .toBe(0);
  return (await new AxeBuilder({ page }).analyze()).violations.map((violation) => violation.id);
}

const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const width of [390, 1280]) {
  test.describe(`記事の一覧の行（幅 ${width}）`, () => {
    test.use({ viewport: { width, height: 844 } });

    test("開いた場合、公開日の新しい順に、題名と日付の行とシリーズの名前の行が出て、タグが出ないこと", async ({
      page,
    }) => {
      await page.goto("/articles");
      await check(page, "ならば 行は題名と日付の下にシリーズの名前の 2 行になる", async () => {
        const dates = await rows(page).evaluateAll((links) =>
          links.map((link) => link.querySelector("time")?.textContent ?? ""),
        );
        expect(dates.length).toBeGreaterThan(1);
        for (const date of dates) expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(dates).toStrictEqual([...dates].sort().reverse());
        const row = await page
          .getByTestId(`article-list-open-${SERIES_ARTICLE_ID}`)
          .evaluate((link) => {
            const [head, meta] = [...link.children];
            const [title, date] = [...(head?.children ?? [])];
            const titleBox = title?.getBoundingClientRect();
            const dateBox = date?.getBoundingClientRect();
            const headBottom = head?.getBoundingClientRect().bottom ?? 0;
            return {
              parts: [link.children.length, head?.children.length],
              title: title?.textContent,
              meta: meta?.textContent,
              dateInTitleLine:
                (dateBox?.top ?? 0) < (titleBox?.bottom ?? 0) &&
                (dateBox?.left ?? 0) >= (titleBox?.right ?? Infinity),
              metaBelowHead: (meta?.getBoundingClientRect().top ?? 0) >= headBottom,
            };
          });
        expect(row).toStrictEqual({
          parts: [2, 2],
          title: expect.stringMatching(/\S/),
          meta: `シリーズ ${SERIES_NAME}`,
          dateInTitleLine: true,
          metaBelowHead: true,
        });
      });
    });
  });
}

test.describe("記事の一覧の行を押す", () => {
  test("題名、日付、シリーズの名前、余白のどこを押しても、その記事のページが開くこと", async ({
    page,
  }) => {
    await page.goto("/articles");
    // constraint: 余白は行の位置で決める。リンクの箱を基準にすると、リンクが行より小さくても通る
    const row = () => page.getByTestId(`article-list-row-${SERIES_ARTICLE_ID}`);
    const points = await row().evaluate((li) => {
      const a = li.firstElementChild ?? li;
      const box = li.getBoundingClientRect();
      const [head, meta] = [...a.children];
      const [title, date] = [...(head?.children ?? [])];
      const center = (element: Element | undefined) => {
        const rect = element?.getClientRects()[0] ?? box;
        return {
          x: rect.left - box.left + rect.width / 2,
          y: rect.top - box.top + rect.height / 2,
        };
      };
      const range = document.createRange();
      range.selectNodeContents(meta ?? a);
      const name = range.getBoundingClientRect();
      return [
        center(title),
        center(date),
        { x: name.right - box.left - 4, y: name.top - box.top + name.height / 2 },
        { x: box.width - 4, y: box.height - 4 },
        { x: 4, y: 4 },
      ];
    });

    for (const position of points) {
      await page.goto("/articles");
      await row().click({ position });
      await check(page, "ならば その記事のページが開く", async () => {
        await expect(page).toHaveURL(new RegExp(`${SERIES_ARTICLE}/?$`));
      });
    }
  });

  test("Tab のキーで行に移った場合、フォーカスの枠が行の全体に出ること", async ({ page }) => {
    await page.goto("/articles");
    const link = rows(page).first();
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press("Tab");
      if (await link.evaluate((a) => a === document.activeElement)) break;
    }
    await check(page, "ならば 行と同じ大きさのリンクに輪が出る", async () => {
      await expect(link).toBeFocused();
      await expect(link).toHaveCSS("outline-style", "solid");
      const row = await page
        .getByTestId(/^article-list-row-/)
        .first()
        .boundingBox();
      const box = await link.boundingBox();
      expect(box?.width).toBe(row?.width);
      expect((row?.height ?? 0) - (box?.height ?? 0)).toBeLessThanOrEqual(1);
    });
  });
});

test.describe("記事の一覧の行にマウスを載せる", () => {
  test("行にマウスを載せた場合、題名の下線が 2px になること", async ({ page }) => {
    await page.goto("/articles");
    const link = page.getByTestId(`article-list-open-${SERIES_ARTICLE_ID}`);
    const title = listRowTitle(link);
    await expect(title).toHaveCSS("text-decoration-line", "underline");
    await expect(title).not.toHaveCSS("text-decoration-thickness", "2px");
    await link.hover();
    await check(page, "ならば 題名の下線が 2px になる", async () => {
      await expect(title).toHaveCSS("text-decoration-line", "underline");
      await expect(title).toHaveCSS("text-decoration-thickness", "2px");
    });
  });
});

test.describe("幅 320 の表示", () => {
  test.use({ viewport: { width: 320, height: 720 } });

  test("記事の一覧で、題名が 2 行になる行は、日付と重ならず、横にはみ出さないこと", async ({
    page,
  }) => {
    await page.goto("/articles");
    await check(page, "ならば 折り返した題名が日付と重ならない", async () => {
      const measured = await rows(page).evaluateAll((links) =>
        links.map((link) => {
          const [title, date] = [...(link.firstElementChild?.children ?? [])];
          const dateBox = (date ?? link).getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(title ?? link);
          const rects = [...range.getClientRects()];
          return {
            lines: new Set(rects.map((r) => Math.round(r.top))).size,
            overlaps: rects.some(
              (r) => r.right > dateBox.left && r.bottom > dateBox.top && r.top < dateBox.bottom,
            ),
          };
        }),
      );
      expect(measured.some((row) => row.lines > 1)).toBe(true);
      expect(measured.filter((row) => row.overlaps)).toStrictEqual([]);
      expect(await horizontalOverflow(page)).toBe(0);
    });
  });

  test("シリーズに入る記事の終わりで、シリーズの名前と何本目かの表示が横にはみ出さないこと", async ({
    page,
  }) => {
    await page.goto(SERIES_ARTICLE);
    const progress = page.getByTestId("article-detail-series-progress");
    await progress.scrollIntoViewIfNeeded();
    await check(page, "ならば 位置の表示が画面の幅に収まる", async () => {
      await expect(page.getByTestId("article-detail-series-link")).toBeVisible();
      await expect(seriesPosition(page, "3 / 5")).toBeVisible();
      expect(await progress.evaluate((p) => p.scrollWidth - p.clientWidth)).toBeLessThanOrEqual(0);
      expect(await horizontalOverflow(page)).toBe(0);
    });
  });
});

for (const theme of ["light", "dark"]) {
  test.describe(`アクセシビリティ（${theme}）`, () => {
    for (const path of ["/articles", SERIES_ARTICLE]) {
      test(`${path} を開いた場合、axe の違反が出ないこと`, async ({ page }) => {
        await presetTheme(page, theme);
        await page.goto(path);
        await check(page, "ならば axe の違反が 0 件になる", async () => {
          expect(await violationIds(page)).toStrictEqual([]);
        });
      });
    }
  });
}
