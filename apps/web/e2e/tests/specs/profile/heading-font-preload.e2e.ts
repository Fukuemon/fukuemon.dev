import { expect, test } from "@playwright/test";

import { uncoveredChars } from "../../fixtures/unicode-range";
import { fontPreloads } from "../../selectors/font-preload";
import { presetSettings } from "../../widgets/actions/preset-settings";

test.describe("トップの見出しの書体の先読み", () => {
  test("ビルドしたトップを開いた場合、head の preload が 1 つで、見出しの書体、太さ、全ての文字がその分割に合うこと", async ({
    page,
  }) => {
    await presetSettings(page, { garden: "off" });
    await page.goto("/");
    await expect(fontPreloads(page)).toHaveCount(1);

    const faces = await fontPreloads(page).evaluate((link) => {
      const path = link instanceof HTMLLinkElement ? new URL(link.href).pathname : "";
      const all = (rules: CSSRuleList): CSSRule[] =>
        [...rules].flatMap((rule) =>
          rule instanceof CSSGroupingRule ? [rule, ...all(rule.cssRules)] : [rule],
        );
      return [...document.styleSheets]
        .flatMap((sheet) => all(sheet.cssRules))
        .filter((rule) => rule instanceof CSSFontFaceRule)
        .filter((rule) => rule.style.getPropertyValue("src").includes(path))
        .map((rule) => ({
          family: rule.style.getPropertyValue("font-family").replace(/["']/g, ""),
          weight: rule.style.getPropertyValue("font-weight"),
          range: rule.style.getPropertyValue("unicode-range"),
        }));
    });
    const heading = await page.getByTestId("top-garden-title").evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        family: (style.fontFamily.split(",")[0] ?? "").trim().replace(/["']/g, ""),
        weight: style.fontWeight,
        text: el.textContent.trim(),
      };
    });

    expect({
      faces: faces.map(({ family, weight }) => ({ family, weight })),
      uncovered: uncoveredChars(heading.text, faces.map((face) => face.range).join(",")),
    }).toStrictEqual({
      faces: [{ family: heading.family, weight: heading.weight }],
      uncovered: [],
    });
  });
});
