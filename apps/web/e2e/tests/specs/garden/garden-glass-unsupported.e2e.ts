import { expect, test } from "@playwright/test";

import { settingsSurface, stationsBar } from "../../selectors/garden";
import {
  siteHeaderBar,
  siteHeaderLogoSurface,
  siteHeaderThemeSurface,
} from "../../selectors/site-header";
import { openStillGarden } from "../../widgets/actions/open-garden";

/** ビルドした CSS の、ガラスを使えないブラウザを判定する条件 */
const SUPPORTS_GLASS = "@supports not (backdrop-filter:blur(1px))";
/** どのブラウザも知らない指定に置き換えると、「使えない」の側の規則が当たる */
const SUPPORTS_UNKNOWN = "@supports not (x-unsupported:0)";

test.beforeEach(() => test.slow());

test.describe("トップの庭の操作の面", () => {
  test("backdrop-filter が使えない場合、ヘッダー、ロゴと明るさのボタンの後ろ、移動帯、歯車、表示の設定の面が不透明になること", async ({
    page,
  }) => {
    let rewritten = 0;
    // constraint: Chromium は backdrop-filter を切れないので、配る CSS の条件を書き換えて、使えないブラウザの規則を当てる
    await page.route("**/*.css", async (route) => {
      const response = await route.fetch();
      const css = await response.text();
      rewritten += css.split(SUPPORTS_GLASS).length - 1;
      await route.fulfill({ response, body: css.replaceAll(SUPPORTS_GLASS, SUPPORTS_UNKNOWN) });
    });
    await openStillGarden(page);
    expect(rewritten).toBeGreaterThan(0);
    await page.getByTestId("top-garden-settings-open").click();
    for (const surface of [
      siteHeaderBar(page),
      siteHeaderLogoSurface(page),
      siteHeaderThemeSurface(page),
      stationsBar(page),
      settingsSurface(page),
      page.getByTestId("site-settings-dialog"),
    ]) {
      await expect(surface).toHaveCSS("backdrop-filter", "none");
      await expect(surface).not.toHaveCSS("background-color", /^rgba\(/);
    }
  });
});
