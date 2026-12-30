import { expect, test } from "@playwright/test";

import { PROFILE_ACTIVITIES, stubActivityPages } from "../../fixtures/profile";
import { htmlElement, mainCards, mainLandmark, profileTerms } from "../../selectors/garden";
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

    test("トップを開いた場合、技術スタックの文と HackBar と会社の名前を出さず、活動を団体の名前と肩書きのリンクで出すこと", async ({
      page,
    }) => {
      await page.goto("/");
      await expect(mainCards(page)).toHaveCount(3);
      await expect(mainLandmark(page)).not.toContainText("技術スタック");
      await expect(mainLandmark(page)).not.toContainText("HackBar");
      const profile = page.getByTestId("top-garden-profile");
      await expect(profile).not.toContainText("オプティム");
      await expect(profileTerms(page)).toHaveText(["活動", "好み"]);
      await expect(page.getByTestId(/^top-garden-activity-\d+$/)).toHaveText(
        PROFILE_ACTIVITIES.map(({ name, title }) => `${name} ${title}`),
      );
      for (const [index, { name, title }] of PROFILE_ACTIVITIES.entries()) {
        await expect(page.getByTestId(/^top-garden-activity-\d+$/).nth(index)).toHaveAccessibleName(
          `${name} ${title}`,
        );
      }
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
