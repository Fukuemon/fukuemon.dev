import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { AUTUMN_NOON } from "../../fixtures/garden-time";
import {
  achievementItems,
  achievementLinks,
  achievementListItems,
  achievementMores,
  careerDetails,
  careerHeading,
  careerSummaries,
  metaDescription,
  portfolioHeading,
  profileHeading,
  workHeadings,
  workImages,
  workItems,
  workLinks,
} from "../../selectors/garden";
import { presetSettings } from "../../widgets/actions/preset-settings";

const openPlainTop = async (
  page: Page,
  settings: Parameters<typeof presetSettings>[1] = { garden: "off" },
) => {
  await presetSettings(page, { garden: "off", ...settings });
  await page.clock.setFixedTime(AUTUMN_NOON);
  await page.goto("/");
};

test.describe("トップの本文と巻末セクション", () => {
  test.describe("JavaScript を無効にした場合", () => {
    test.use({ javaScriptEnabled: false, viewport: { width: 1280, height: 800 } });

    test("h1 が Fukuemon になり、3 つのセクションと巻末のリンクが全部読め、巻末に印と「最初に戻る」のボタンと終わりの文が出ないこと", async ({
      page,
    }) => {
      await page.goto("/");
      await expect(page).toHaveTitle(/Fukuemon/);
      await expect(metaDescription(page)).toHaveAttribute("content", /Web Engineer/);
      await expect(metaDescription(page)).not.toHaveAttribute("content", /うぇぶえんじにあ/);
      await expect(profileHeading(page)).toBeVisible();
      await expect(page.getByTestId("top-garden-profile")).toContainText("Yuya Fukura");
      await expect(page.getByTestId("top-garden-profile")).toContainText("Web Engineer");
      await expect(page.getByTestId("top-garden-profile")).not.toContainText("うぇぶえんじにあ");
      await expect(page.getByTestId("top-garden-profile")).toContainText(
        "好み妻、甘いもの、運動、自然",
      );
      await expect(careerHeading(page)).toBeVisible();
      await expect(careerDetails(page).last()).toHaveAttribute("open", "");
      await expect(page.getByTestId("top-garden-career")).toContainText("農業分野のサービス開発");
      await expect(portfolioHeading(page)).toBeVisible();
      await expect(achievementListItems(page, "登壇と運営")).toContainText([
        "Go Workshop Conference 2025 IN KOBE",
        "メモ整理が苦手な者による頑張らないObsidian活用術",
      ]);
      await expect(achievementListItems(page, "執筆")).toContainText([
        "Playwright の E2E テストの整備を通して気づいた",
        "今日からはじめる知識管理",
        "GDG Greater Kwansai の紹介",
        "OpenAPIの仕様書から指定した",
      ]);
      await expect(achievementMores(page)).toHaveCount(0);
      await expect(workHeadings(page)).toHaveText([
        "fukuemon.dev",
        "depwalk",
        "訪問看護施設の業務改善",
        "agent-harness",
      ]);
      await expect(page.getByTestId("top-garden-portfolio")).not.toContainText("整備中です。");
      await expect(page.getByTestId("top-garden-colophon")).toBeVisible();
      await expect(page.getByTestId("top-garden-colophon")).toHaveText(
        "記事一覧 プレイグラウンド一覧",
        { useInnerText: true },
      );
      await expect(page.getByTestId("top-garden-colophon-articles")).toBeVisible();
      await expect(page.getByTestId("top-garden-colophon-playground")).toBeVisible();
      await expect(page.getByTestId("top-garden-colophon-articles")).toHaveAttribute(
        "href",
        "/articles",
      );
      await expect(page.getByTestId("top-garden-colophon-playground")).toHaveAttribute(
        "href",
        "/playground",
      );
    });
  });

  test.describe("登壇と執筆の一覧と、作品の一覧", () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test("リンクのある 1 件は日付、種類、題を含む 1 つのリンクになり、リンクの無い 1 件はリンクを持たないこと", async ({
      page,
    }) => {
      await openPlainTop(page);
      const talks = achievementListItems(page, "登壇と運営");
      await expect(achievementLinks(talks.first())).toHaveCount(0);
      await expect(achievementLinks(talks.last())).toHaveAccessibleName(
        /2025\/07\/25\s+登壇\s+メモ整理が苦手な者による頑張らないObsidian活用術/,
      );
    });

    test("登壇と運営が 2 件、執筆が 4 件出て、5 件のリンクがそれぞれの記事を指すこと", async ({
      page,
    }) => {
      await openPlainTop(page);
      await expect(achievementListItems(page, "登壇と運営")).toHaveCount(2);
      await expect(achievementListItems(page, "執筆")).toHaveCount(4);
      const hrefs = [
        "https://speakerdeck.com/optim/20250725-obsidian-fukuura",
        "https://tech-blog.optim.co.jp/entry/2026/12/23/100000",
        "https://tech-blog.optim.co.jp/entry/2025/12/25/100000",
        "https://qiita.com/fukuemon0709/items/cd8e6de4e1269458dcd3",
        "https://zenn.dev/fukuemon/articles/1a918a5ade7cf7",
      ];
      const links = achievementLinks(achievementItems(page));
      await expect(links).toHaveCount(hrefs.length);
      for (const [index, href] of hrefs.entries()) {
        await expect(links.nth(index)).toHaveAttribute("href", href);
      }
    });

    test("画像は 1 件目の作品だけに出て、遅れて読み込み、各作品のリンクが同じタブで開く先を指すこと", async ({
      page,
    }) => {
      await openPlainTop(page);
      await expect(workImages(workItems(page))).toHaveCount(1);
      const image = workImages(workItems(page).first());
      await expect(image).toHaveAccessibleName("fukuemon.dev のトップの、秋の昼の庭");
      await expect(image).toHaveAttribute("loading", "lazy");
      const hrefs = [
        "https://github.com/Fukuemon/fukuemon.dev",
        "https://github.com/Fukuemon/depwalk",
        "https://youtu.be/2rlU68ikCJs",
        "https://agent-harness-docs.emon-apps.workers.dev",
      ];
      await expect(workLinks(workItems(page))).toHaveCount(hrefs.length);
      for (const [index, href] of hrefs.entries()) {
        const link = workLinks(workItems(page).nth(index));
        await expect(link).toHaveAttribute("href", href);
        await expect(link).not.toHaveAttribute("target", /.*/);
      }
    });

    for (const colorScheme of ["light", "dark"] as const) {
      test(`経歴とポートフォリオの axe の違反が 0 件であること（${colorScheme}）`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme });
        await openPlainTop(page);
        const result = await new AxeBuilder({ page })
          .include('[data-testid="top-garden-career"]')
          .include('[data-testid="top-garden-portfolio"]')
          .analyze();
        expect(result.violations).toStrictEqual([]);
      });
    }
  });

  test.describe("PC の幅（1280px）の通常ページ表示", () => {
    test.use({ viewport: { width: 1280, height: 800 }, colorScheme: "light" });

    test("名前が 56px、セクション見出しが 40px の縦書き、本文が 17px、経歴の年と名前が横に並ぶこと", async ({
      page,
    }) => {
      await openPlainTop(page);
      const nameSize = await profileHeading(page).evaluate((el) =>
        parseFloat(getComputedStyle(el).fontSize),
      );
      const careerStyle = await careerHeading(page).evaluate((el) => {
        const s = getComputedStyle(el);
        return { size: parseFloat(s.fontSize), writingMode: s.writingMode };
      });
      const portfolioStyle = await portfolioHeading(page).evaluate((el) => {
        const s = getComputedStyle(el);
        return { size: parseFloat(s.fontSize), writingMode: s.writingMode };
      });
      const bodySize = await page
        .getByTestId("top-garden-profile")
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      const careerRow = await careerSummaries(page)
        .first()
        .evaluate((el) => {
          const spans = [...el.querySelectorAll(":scope > span")];
          const [year, title] = spans;
          if (!year || !title) return null;
          const yRect = year.getBoundingClientRect();
          const tRect = title.getBoundingClientRect();
          return {
            sideBySide: tRect.left > yRect.right - 1 && Math.abs(tRect.top - yRect.top) < 16,
          };
        });

      expect({
        nameSize,
        careerStyle,
        portfolioStyle,
        bodySize,
        careerRow,
      }).toStrictEqual({
        nameSize: 56,
        careerStyle: { size: 40, writingMode: "vertical-rl" },
        portfolioStyle: { size: 40, writingMode: "vertical-rl" },
        bodySize: 17,
        careerRow: { sideBySide: true },
      });
    });

    test("巻末には記事一覧とプレイグラウンド一覧へのリンクだけが表示され、印と「最初に戻る」のボタンと終わりの文が出ないこと", async ({
      page,
    }) => {
      await openPlainTop(page);
      await expect(page.getByTestId("top-garden-colophon")).toHaveText(
        "記事一覧 プレイグラウンド一覧",
        { useInnerText: true },
      );
      await expect(page.getByTestId("top-garden-colophon-articles")).toBeVisible();
      await expect(page.getByTestId("top-garden-colophon-playground")).toBeVisible();
    });
  });

  test.describe("スマホの幅（375px）の通常ページ表示", () => {
    test.use({ viewport: { width: 375, height: 812 }, colorScheme: "light" });

    test("名前が 42px、セクション見出しが 34px の横書き、本文が 17px であること", async ({
      page,
    }) => {
      await openPlainTop(page);
      const nameSize = await profileHeading(page).evaluate((el) =>
        parseFloat(getComputedStyle(el).fontSize),
      );
      const careerStyle = await careerHeading(page).evaluate((el) => {
        const s = getComputedStyle(el);
        return { size: parseFloat(s.fontSize), writingMode: s.writingMode };
      });
      const bodySize = await page
        .getByTestId("top-garden-profile")
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

      expect({ nameSize, careerStyle, bodySize }).toStrictEqual({
        nameSize: 42,
        careerStyle: { size: 34, writingMode: "horizontal-tb" },
        bodySize: 17,
      });
    });
  });

  for (const width of [320, 375, 390, 1280] as const) {
    test.describe(`幅 ${width}px のプロフィールのリンクと折り返し・横スクロール`, () => {
      test.use({ viewport: { width, height: 800 }, colorScheme: "light" });

      test("全リンクの押す高さが 44px 以上あり、名前が 1 行に収まり、横スクロールが発生しないこと", async ({
        page,
      }) => {
        await openPlainTop(page);
        const activityHeights = await page
          .getByTestId(/^top-garden-activity-\d+$/)
          .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
        const socialBoxes = await page.getByTestId(/^top-garden-social-.+$/).evaluateAll((els) =>
          els.map((el) => {
            const rect = el.getBoundingClientRect();
            return { width: rect.width, height: rect.height };
          }),
        );
        const achievementHeights = await achievementLinks(achievementItems(page)).evaluateAll(
          (els) => els.map((el) => el.getBoundingClientRect().height),
        );
        const workHeights = await workLinks(workItems(page)).evaluateAll((els) =>
          els.map((el) => el.getBoundingClientRect().height),
        );
        const headingLines = await profileHeading(page).evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return new Set(
            [...range.getClientRects()]
              .filter((rect) => rect.width > 0 && rect.height > 0)
              .map((rect) => Math.round(rect.top)),
          ).size;
        });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        expect({
          activityCount: activityHeights.length,
          smallActivities: activityHeights.filter((h) => h < 44).length,
          socialCount: socialBoxes.length,
          smallSocials: socialBoxes.filter((b) => b.width < 44 || b.height < 44).length,
          headingLines,
          overflow,
          achievementCount: achievementHeights.length,
          smallAchievements: achievementHeights.filter((h) => h < 44).length,
          workCount: workHeights.length,
          smallWorks: workHeights.filter((h) => h < 44).length,
        }).toStrictEqual({
          activityCount: 2,
          smallActivities: 0,
          socialCount: 2,
          smallSocials: 0,
          headingLines: 1,
          overflow: false,
          achievementCount: 5,
          smallAchievements: 0,
          workCount: 4,
          smallWorks: 0,
        });
      });
    });
  }
});
