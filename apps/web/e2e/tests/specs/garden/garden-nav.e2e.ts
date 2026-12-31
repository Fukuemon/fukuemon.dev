import { expect, test, type Page } from "@playwright/test";

import { present } from "../../fixtures/present";
import { htmlElement, profileLinks, stations, stationsBar } from "../../selectors/garden";
import { presetSettings } from "../../widgets/actions/preset-settings";
import { seenBefore } from "../../widgets/actions/seen-before";

// constraint: SwiftShader は場面の準備に数秒かかるので、テストの時間の上限を 3 倍にする
test.beforeEach(() => test.slow());

async function openGarden(page: Page) {
  await seenBefore(page);
  await presetSettings(page, { season: "summer", time: "day", motion: "off" });
  await page.goto("/");
  await expect(htmlElement(page)).toHaveClass(/garden-ready/);
}

const gearButton = (page: Page) => page.getByTestId("top-garden-settings-open");

for (const width of [320, 390]) {
  test.describe(`幅 ${width}px の庭の下のナビ`, () => {
    test.use({ viewport: { width, height: 844 } });

    test("帯は 58px で、歯車は 58px の円になって右に分かれ、項目は 44px 以上で文字が切れず、横にはみ出さないこと", async ({
      page,
    }) => {
      await openGarden(page);
      const bar = present(await stationsBar(page).boundingBox());
      const gear = present(await gearButton(page).boundingBox());
      expect({
        bar: [bar.x, bar.height],
        gear: [gear.width, gear.height],
        gap: gear.x - (bar.x + bar.width),
        right: width - (gear.x + gear.width),
        bottom: 844 - (bar.y + bar.height),
      }).toStrictEqual({ bar: [12, 58], gear: [58, 58], gap: 8, right: 12, bottom: 12 });
      const items = await stations(page).evaluateAll((els) =>
        els.map((el) => {
          const box = el.getBoundingClientRect();
          const label = el.querySelector("span");
          return (
            box.width >= 44 &&
            box.height >= 44 &&
            label !== null &&
            label.scrollWidth <= el.clientWidth
          );
        }),
      );
      expect(items).toStrictEqual([true, true, true]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      ).toBe(true);
    });
  });
}

test.describe("幅 390px の庭の下のナビの見た目", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("項目の名前は文字だけで、アイコンは 20px の線の絵として読み上げから外れること", async ({
    page,
  }) => {
    await openGarden(page);
    for (const [i, name] of ["プロフィール", "経歴", "ポートフォリオ"].entries()) {
      await expect(stations(page).nth(i)).toHaveAccessibleName(name);
      const icon = stations(page).nth(i).locator("svg");
      await expect(icon).toHaveAttribute("aria-hidden", "true");
      await expect(icon).toHaveCSS("width", "20px");
      await expect(icon).toHaveCSS("stroke-width", "1.5px");
    }
  });

  test("今いる項目だけに地の色が付き、ほかの項目より太くならないこと", async ({ page }) => {
    await openGarden(page);
    const styles = () =>
      stations(page).evaluateAll((els) =>
        els.map((el) => {
          const s = getComputedStyle(el);
          return [s.fontWeight, s.backgroundColor === "rgba(0, 0, 0, 0)"];
        }),
      );
    expect(await styles()).toStrictEqual([
      ["700", false],
      ["700", true],
      ["700", true],
    ]);
  });

  test("強制カラーの場合、今いる項目だけに 2px の枠が付くこと", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await openGarden(page);
    await expect(stations(page).nth(0)).toHaveCSS("border-top-width", "2px");
    await expect(stations(page).nth(1)).toHaveCSS("border-top-width", "0px");
  });

  test("一番下まで送った場合、巻末のリンクが帯と歯車より上にあること", async ({ page }) => {
    await openGarden(page);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const last = page.getByTestId("top-garden-colophon").getByRole("link").last();
    await expect
      .poll(async () => {
        const box = present(await last.boundingBox());
        return box.y + box.height <= present(await gearButton(page).boundingBox()).y;
      })
      .toBe(true);
  });
});

for (const { width, height } of [
  { width: 320, height: 640 },
  { width: 390, height: 664 },
]) {
  test.describe(`${width}×${height}px の庭を開いた直後`, () => {
    test.use({ viewport: { width, height } });

    test("GitHub と X のリンクの枠の全体が、帯と歯車より上にあり、押せること", async ({ page }) => {
      await openGarden(page);
      const navTop = present(await stationsBar(page).boundingBox()).y;
      await expect(profileLinks(page)).toHaveCount(2);
      for (const link of await profileLinks(page).all()) {
        const box = present(await link.boundingBox());
        expect(box.y + box.height).toBeLessThanOrEqual(navTop);
        await link.click({ trial: true });
      }
    });
  });
}

test.describe("390×844px の庭を開いた直後", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("プロフィールの上の余白が、高さの 47% のままであること", async ({ page }) => {
    await openGarden(page);
    const top = await page
      .getByTestId("top-garden-profile")
      .locator("[data-garden-margin]")
      .first()
      .evaluate((el) => el.getBoundingClientRect().top);
    expect(Math.abs(top - 844 * 0.47)).toBeLessThan(1);
  });
});
