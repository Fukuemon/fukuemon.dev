// constraint: 字幕はシナリオ S4「ビューアーで状態、幅、ダイアログを切り替える」の文と同じにし、直すときは docs/verification/459/index.md も直す
import { expect, test } from "@playwright/test";
import { check, intro, step } from "@fukuemon/e2e/caption";

// constraint: ビューアーは上端に状態と幅の操作欄を持つので、字幕を下に出す
const BOTTOM = { position: "bottom" } as const;

test("S4 ビューアーで状態、幅、ダイアログを切り替える", async ({ page }) => {
  await step(
    page,
    "前提 3 ペインビューアーで、記事の詳細を開いている",
    async () => {
      await page.goto("/screens/index.html");
      await page.getByTestId("tree-screen-article-detail").click();
    },
    BOTTOM,
  );
  await intro(
    page,
    "3 ペインビューアーで、状態、幅、ダイアログを切り替えると\n中央の画像が選んだものに替わる",
  );

  await step(
    page,
    "もし 状態を「埋め込み起動後」に切り替える",
    async () => {
      await page.getByTestId("state-select").selectOption("embed-opened");
    },
    BOTTOM,
  );
  await check(
    page,
    "ならば 中央の画像が埋め込み起動後の画像に替わる",
    async () => {
      await expect(page.getByTestId("snapshot-image")).toHaveAttribute(
        "src",
        "snapshots/article-detail/embed-opened.desktop.png",
      );
      await expect(page.getByTestId("snapshot-image")).not.toHaveJSProperty("naturalWidth", 0);
    },
    BOTTOM,
  );

  await step(
    page,
    "もし 幅を「スマホ 375」に切り替える",
    async () => {
      await page.getByTestId("viewport-btn-mobile").click();
    },
    BOTTOM,
  );
  await check(
    page,
    "ならば 中央の画像がスマホの幅の画像に替わる",
    async () => {
      await expect(page.getByTestId("viewport-btn-mobile")).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId("snapshot-image")).toHaveAttribute(
        "src",
        "snapshots/article-detail/embed-opened.mobile.png",
      );
      await expect(page.getByTestId("snapshot-image")).not.toHaveJSProperty("naturalWidth", 0);
    },
    BOTTOM,
  );

  await step(
    page,
    "もし 左の一覧で「トップの庭」を押す",
    async () => {
      await page.getByTestId("tree-screen-top-garden").click();
    },
    BOTTOM,
  );
  await step(
    page,
    "かつ 左の一覧で「表示の設定ダイアログ」を押す",
    async () => {
      await page.getByTestId("tree-dialog-site-settings-dialog").click();
    },
    BOTTOM,
  );
  await check(
    page,
    "ならば トップの庭の画像にダイアログの画像が重なって出る",
    async () => {
      await expect(page.getByTestId("snapshot-image")).toHaveAttribute(
        "src",
        "snapshots/top-garden/garden.mobile.png",
      );
      await expect(page.getByTestId("dialog-overlay")).toBeVisible();
      await expect(page.getByTestId("dialog-modal")).toBeVisible();
      await expect(page.getByTestId("dialog-modal")).toContainText("表示の設定ダイアログ");
      await expect(page.getByTestId(/^dialog-hotspot-\d+$/)).toHaveCount(9);
    },
    BOTTOM,
  );

  await step(
    page,
    "もし ダイアログの要素を 1 つ押す",
    async () => {
      await page.getByTestId("dialog-hotspot-1").click();
    },
    BOTTOM,
  );
  await step(
    page,
    "(撮影のため、右のペインを押した要素の詳細まで送る)",
    async () => {
      await page.getByTestId("detail-element-1").scrollIntoViewIfNeeded();
    },
    BOTTOM,
  );
  await check(
    page,
    "ならば 右のペインにその要素の詳細が出る",
    async () => {
      const detail = page.getByTestId("detail-element-1");
      await expect(detail).toHaveClass(/is-selected/);
      await expect(detail).toHaveAttribute("data-element-name", "ダイアログ見出し");
      await expect(detail).toBeVisible();
    },
    BOTTOM,
  );
});
