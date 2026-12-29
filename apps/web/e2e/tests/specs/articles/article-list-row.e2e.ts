import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { check } from "@fukuemon/e2e/caption";
import { codeBlocks } from "../../selectors/article-body";
import { presetTheme } from "../../widgets/actions/preset-theme";

const SERIES_ARTICLE = "/articles/article-elements/playground-node";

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
        const lines = await rows(page).evaluateAll((links) =>
          links.map((link) => {
            const [head, meta] = [...link.children];
            const [title, date] = [...(head?.children ?? [])];
            return {
              title: title?.textContent,
              date: date?.textContent,
              meta: meta?.textContent,
              metaBelowHead:
                (meta?.getBoundingClientRect().top ?? 0) >=
                (head?.getBoundingClientRect().bottom ?? 0),
            };
          }),
        );
        expect(lines.length).toBeGreaterThan(1);
        const dates = lines.map((line) => line.date ?? "");
        expect(dates).toStrictEqual([...dates].sort().reverse());
        for (const line of lines) {
          expect(line.title).toMatch(/\S/);
          expect(line.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
          expect(line.meta).toMatch(/^シリーズ \S/);
          expect(line.metaBelowHead).toBe(true);
        }
      });
    });
  });
}

test.describe("記事の一覧の行を押す", () => {
  test("題名、日付、シリーズの名前、余白のどこを押しても、その記事のページが開くこと", async ({
    page,
  }) => {
    await page.goto("/articles");
    const link = rows(page).first();
    await expect(link).toHaveAttribute("href", /^\/articles\//);
    const href = await link.evaluate((a: HTMLAnchorElement) => a.pathname);
    // constraint: 余白は行の位置で決める。リンクの箱を基準にすると、リンクが行より小さくても通る
    const row = () => page.getByTestId(/^article-list-row-/).first();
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
        await expect(page).toHaveURL(new RegExp(`${href}/?$`));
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
          const dateLeft = date?.getBoundingClientRect().left ?? 0;
          const rects = [...(title?.getClientRects() ?? [])];
          const range = document.createRange();
          range.selectNodeContents(title ?? link);
          const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
          return { lines, overlaps: rects.some((r) => r.right > dateLeft) };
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
