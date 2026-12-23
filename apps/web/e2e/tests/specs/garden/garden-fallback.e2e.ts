import { expect, test } from "@playwright/test";

import { PROFILE_ACTIVITIES, stubActivityPages } from "../../fixtures/profile";
import { htmlElement, mainCards, mainLandmark } from "../../selectors/garden";
import { overwriteSeason } from "../../widgets/actions/overwrite-season";

test.use({ launchOptions: { args: ["--disable-3d-apis"] } });

test.describe("トップの庭", () => {
  test.describe("季節の値が想定の形でない場合", () => {
    test("トップを開いた場合、警告を出してふつうのページに戻すこと", async ({ page }) => {
      await overwriteSeason(page, "monsoon");
      const warning = page.waitForEvent("console", (message) =>
        message.text().startsWith("data-season か data-time の値が、季節と時間帯でない"),
      );
      await page.goto("/");
      expect((await warning).type()).toBe("warning");
      await expect(htmlElement(page)).not.toHaveClass(/stage-on/);
      await expect(page.getByTestId("top-garden-stage")).toBeHidden();
    });
  });

  test.describe("WebGL が使えない場合", () => {
    test("トップを開いた場合、庭を出さずにふつうのページを出すこと", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByTestId("top-garden-stage")).toBeHidden();
    });

    test("トップを開いた場合、技術スタックの文と活動の役職を出さず、活動を団体の名前のリンクで出すこと", async ({
      page,
    }) => {
      await page.goto("/");
      await expect(mainCards(page)).toHaveCount(3);
      await expect(mainLandmark(page)).not.toContainText("技術スタック");
      await expect(mainLandmark(page)).not.toContainText(/organizer|HackBar|\bTA\b/);
      await expect(page.getByTestId(/^top-garden-activity-\d+$/)).toHaveText(
        PROFILE_ACTIVITIES.map(({ name }) => name),
      );
    });

    for (const [index, activity] of PROFILE_ACTIVITIES.entries()) {
      test(`${activity.name} のリンクを押した場合、団体のページを同じタブで開くこと`, async ({
        page,
      }) => {
        await stubActivityPages(page);
        await page.goto("/");
        const link = page.getByTestId(/^top-garden-activity-\d+$/).nth(index);
        await expect(link).not.toHaveAttribute("target");
        await link.click();
        await expect(page).toHaveURL(activity.url);
      });
    }
  });
});
