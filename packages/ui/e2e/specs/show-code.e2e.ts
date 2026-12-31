import { expect, test } from "@playwright/test";

import { docsFrame, sourcePanels } from "../selectors/storybook-docs";

// Button.stories.tsx の export の名前。順は Button.mdx の Canvas の順
const BUTTON_STORIES = [
  "Primary",
  "PrimaryHover",
  "PrimaryFocus",
  "PrimaryDisabled",
  "Secondary",
  "Danger",
  "Loading",
  "SecondaryLoading",
  "Small",
  "ExtraSmall",
  "ExtraSmallPressed",
  "Pill",
  "NarrowPill",
  "NarrowPillPressed",
  "CompactHoverAndDisabledOnPane",
];

test("Button の Docs のページを開いた直後にテーマを選ぶと、全ての story の Show code が story のソースから作ったコードを出す", async ({
  page,
}) => {
  await page.goto("/?path=/docs/コンポーネント-base-button--docs");
  // Docs のページが story を描き終える前に選び、描画の途中で globals が変わる場面にする
  // constraint: ツールバーの中で指す。ツールバーのボタンが出る前は、サイドバーの「ThemedImage」も /^Theme/ に一致する
  await page
    .getByRole("toolbar")
    .getByRole("button", { name: /^Theme/ })
    .click();
  await page
    .getByRole("listbox", { name: "Theme" })
    .getByRole("option", { name: "ダーク" })
    .click();

  const frame = docsFrame(page);
  const showCode = frame.getByRole("switch", { name: "Show code" });
  // constraint: テーマの切り替えで Docs のページが描き直されると、開いた Show code は閉じる。開くところから確認までを繰り返す
  await expect(async () => {
    await showCode.nth(BUTTON_STORIES.length - 1).waitFor();
    // constraint: Canvas が増えても開き残さないよう、全て押す。押した switch は名前が Hide code に変わる
    while ((await showCode.count()) > 0) await showCode.first().click();
    await expect(sourcePanels(frame)).toHaveText(
      BUTTON_STORIES.map((name) => new RegExp(`^const ${name} = \\(\\) =>[\\s\\S]*<Button`)),
      { timeout: 1000 },
    );
  }).toPass();
});
