import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { captureScreenSnapshot, readScreenHarness } from "@fukuemon/e2e/screens";

import { AUTUMN_NOON } from "../tests/fixtures/garden-time";
import { stubPlayground } from "../tests/fixtures/stub-playground";
import { htmlElement } from "../tests/selectors/garden";
import { presetSettings } from "../tests/widgets/actions/preset-settings";
import { seenBefore } from "../tests/widgets/actions/seen-before";
import { unbuiltNames } from "./unbuilt-elements";

/** 画面仕様の PNG と座標を撮る。仕様書の状態ごとに、開き方と、その状態で出ない構成要素を並べる。 */

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

type ViewportName = "desktop" | "mobile";

type Viewport = { name: ViewportName; width: number; height: number };

const harness = readScreenHarness(`${ROOT}agent-harness.json`);

const SNAPSHOTS_DIR = `${ROOT}${harness.screens.snapshots_dir}`;

const VIEWPORTS: Viewport[] = (["desktop", "mobile"] as const).map((name) => ({
  name,
  ...harness.screens.viewports[name],
}));

type Target = {
  screenId: string;
  stateId: string;
  markdown: string;
  /** 縦にスクロールするページは、ページの高さまで画面を伸ばして撮る。 */
  fullPage: boolean;
  open: (page: Page) => Promise<void>;
  absent: (viewport: ViewportName) => string[];
  /** 画面をページの高さに変えた後、座標と画像を取る前に待つ。 */
  settle?: (page: Page) => Promise<void>;
};

const SERIES_ARTICLE = "/articles/article-elements/body-and-figure";
const EMBED_ARTICLE = "/articles/article-elements/playground-sql";

/** 2 回目以降の訪問として、秋の昼の庭を開く。アニメーションは、渡さなければ止め、カメラを 1 フレームで行き先に着かせる。 */
const openGarden = async (
  page: Page,
  settings: { garden: "on" | "off"; motion?: "on" | "off" },
) => {
  await seenBefore(page);
  await presetSettings(page, { motion: "off", ...settings });
  await page.clock.setFixedTime(AUTUMN_NOON);
  await page.goto("/");
  // constraint: 明るさのボタンは押せるようになるまで隠れるので、待たずに撮ると画像に写らない
  await page.getByTestId("site-header-theme").waitFor();
};

/** 歯車から表示の設定を開き、開くときのフェードを終えるまで待つ。 */
const openSettings = async (page: Page) => {
  await page.getByTestId("top-garden-settings-open").click();
  const dialog = page.getByTestId("site-settings-dialog");
  await expect(dialog).toBeVisible();
  await dialog.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
};

const transitionsFinished = async (page: Page) => {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a instanceof CSSTransition)
        .map((a) => a.finished),
    ),
  );
};

/** 面は画面の大きさが変わると段の高さを計算し直し、動いて新しい位置に移る。 */
const resizeSettled = async (page: Page) => {
  // constraint: resize の処理は次の描画で実行されるので、2 フレーム待ってから動きを集める
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  await transitionsFinished(page);
};

const LIVE_REGION = "読み上げ通知領域";

const BOTTOM_BAR = ["下のバー", "下のバー「記事」", "下のバー「プレイグラウンド」"];
/** 下のバーを出すページで、幅 48rem 未満のヘッダーに出ないリンク */
const HEADER_NAV = ["ヘッダーナビ「記事」", "ヘッダーナビ「プレイグラウンド」"];
const BAR = ["バーのペインボタン"];
const OPEN_CODE = "「コード」ボタン";
/** 面の中の操作。閉じた面と、幅 48rem 以上では見えない */
const SHEET = ["面の高さを変えるボタン"];
/** 面を閉じる操作。面を開き、幅が 48rem 以上のときだけ出る */
const CLOSE = "コードの画面を閉じるボタン";
/** 本文の図と画像の下に、スクリプトが足すボタン */
const ZOOM_OPEN = "「大きく見る」ボタン";
/** 拡大の面と、その中の操作。面を閉じている間は見えない */
const ZOOM = ["拡大の面", "拡大の面の閉じるボタン"];
/** 記事と枠が接続した後か、起動の後に別の節へ読み進めたときだけ出る */
const CONNECTED = ["節のコードを切り替えるボタン", "バーの「保存」ボタン", "バーの「実行」ボタン"];

const GARDEN_ONLY = [
  "立体の庭ステージ",
  "立体の庭の描画領域",
  "「スキップ」ボタン",
  "庭の中の移動帯",
  "庭の中の移動ボタン",
];

const TARGETS: Target[] = [
  {
    screenId: "site-layout",
    stateId: "initial",
    markdown: "docs/screens/site/site-layout.md",
    fullPage: false,
    open: async (page) => {
      await page.goto("/404");
    },
    absent: (viewport) => (viewport === "desktop" ? BOTTOM_BAR : HEADER_NAV),
  },
  {
    screenId: "not-found",
    stateId: "initial",
    markdown: "docs/screens/site/not-found.md",
    fullPage: true,
    open: async (page) => {
      await page.goto("/404");
    },
    absent: () => [],
  },
  {
    screenId: "article-list",
    stateId: "initial",
    markdown: "docs/screens/articles/article-list.md",
    fullPage: true,
    open: async (page) => {
      await page.goto("/articles");
    },
    absent: () => unbuiltNames("article-list"),
  },
  {
    screenId: "series-detail",
    stateId: "initial",
    markdown: "docs/screens/articles/series-detail.md",
    fullPage: true,
    open: async (page) => {
      await page.goto("/series/article-elements");
    },
    absent: () => [],
  },
  {
    screenId: "article-detail",
    stateId: "initial",
    markdown: "docs/screens/articles/article-detail.md",
    fullPage: true,
    open: async (page) => {
      await page.goto(SERIES_ARTICLE);
    },
    absent: () => [
      ...unbuiltNames("article-detail").filter((name) => name !== ZOOM_OPEN),
      ...ZOOM,
      "実行環境の埋め込み枠",
      "実行環境を開く操作",
      OPEN_CODE,
      ...BAR,
      ...SHEET,
      CLOSE,
      ...CONNECTED,
      "「前の記事」リンク",
    ],
  },
  {
    screenId: "article-detail",
    stateId: "embed-ready",
    markdown: "docs/screens/articles/article-detail.md",
    fullPage: true,
    open: async (page) => {
      await page.goto(EMBED_ARTICLE);
    },
    absent: (viewport) => [
      ...unbuiltNames("article-detail"),
      ...ZOOM,
      ...(viewport === "desktop" ? [OPEN_CODE] : []),
      ...BAR,
      ...SHEET,
      CLOSE,
      ...CONNECTED,
      "「次の記事」リンク",
    ],
  },
  {
    screenId: "article-detail",
    stateId: "embed-opened",
    markdown: "docs/screens/articles/article-detail.md",
    fullPage: true,
    open: async (page) => {
      await stubPlayground(page);
      await page.goto(EMBED_ARTICLE);
      await page.locator('[data-testid^="article-detail-playground-open-"]').click();
      await expect(page.locator(".playground-embed-frame")).toBeVisible();
      // constraint: 面は開く動きの途中だと背後の本文が透けて写る
      await transitionsFinished(page);
    },
    settle: resizeSettled,
    absent: (viewport) => [
      ...unbuiltNames("article-detail"),
      ...ZOOM,
      ...(viewport === "desktop" ? [...BAR, ...SHEET] : [CLOSE]),
      OPEN_CODE,
      ...CONNECTED,
      "「次の記事」リンク",
    ],
  },
  {
    screenId: "playground-list",
    stateId: "initial",
    markdown: "docs/screens/site/playground-list.md",
    fullPage: true,
    open: async (page) => {
      await page.goto("/playground");
    },
    absent: () => [],
  },
  {
    screenId: "top-garden",
    stateId: "garden",
    markdown: "docs/screens/site/top-garden.md",
    fullPage: false,
    open: async (page) => {
      await openGarden(page, { garden: "on" });
      await expect(htmlElement(page)).toHaveClass(/garden-ready/);
    },
    absent: () => [
      ...unbuiltNames("top-garden"),
      "薄墨の背景",
      "「スキップ」ボタン",
      LIVE_REGION,
      "経歴セクション",
      "経歴項目",
      "執筆の項目",
      "ポートフォリオセクション",
      "作品の項目",
      "作品の題のリンク",
      "「大きく見る」ボタン",
      "拡大の面",
      "拡大の面の閉じるボタン",
      "巻末セクション",
      "巻末「記事一覧」リンク",
      "巻末「プレイグラウンド一覧」リンク",
    ],
  },
  {
    screenId: "top-garden",
    stateId: "intro",
    markdown: "docs/screens/site/top-garden.md",
    fullPage: false,
    open: async (page) => {
      await presetSettings(page, { motion: "on", garden: "on" });
      await page.clock.install({ time: AUTUMN_NOON });
      await page.goto("/");
      await expect(page.getByTestId("top-garden-skip")).toBeVisible();
      await expect(htmlElement(page)).toHaveClass(/ink-ready/);
      const now = await page.evaluate(() => Date.now());
      await page.clock.pauseAt(now + 500);
      await page
        .locator(".ink-gate")
        .evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
      await expect(htmlElement(page)).not.toHaveClass(/\benter\b/);
    },
    absent: () => [
      "薄墨の背景",
      "活動リンク",
      "外部アカウントリンク",
      "経歴項目",
      "執筆の項目",
      "「ほかの N 件」",
      "庭の中の移動帯",
      "庭の中の移動ボタン",
      "トップフッター",
      "「表示の設定」ボタン",
      LIVE_REGION,
      "立体の庭の描画領域",
      "プロフィールセクション",
      "プロフィール見出し",
      "経歴セクション",
      "ポートフォリオセクション",
      "作品の項目",
      "作品の題のリンク",
      "「大きく見る」ボタン",
      "拡大の面",
      "拡大の面の閉じるボタン",
      "巻末セクション",
      "巻末「記事一覧」リンク",
      "巻末「プレイグラウンド一覧」リンク",
    ],
  },
  {
    screenId: "top-garden",
    stateId: "plain",
    markdown: "docs/screens/site/top-garden.md",
    fullPage: true,
    open: async (page) => {
      await openGarden(page, { garden: "off" });
    },
    absent: () => [
      ...unbuiltNames("top-garden"),
      ...GARDEN_ONLY,
      LIVE_REGION,
      "拡大の面",
      "拡大の面の閉じるボタン",
    ],
  },
  {
    screenId: "site-settings-dialog",
    stateId: "open",
    markdown: "docs/screens/site/site-settings-dialog.md",
    fullPage: false,
    open: async (page) => {
      await openGarden(page, { garden: "on", motion: "on" });
      await expect(htmlElement(page)).toHaveClass(/garden-ready/);
      await openSettings(page);
    },
    absent: () => [],
  },
  {
    screenId: "site-settings-dialog",
    stateId: "intro-disabled",
    markdown: "docs/screens/site/site-settings-dialog.md",
    fullPage: false,
    open: async (page) => {
      await openGarden(page, { garden: "off" });
      await openSettings(page);
      await expect(page.getByTestId("site-settings-dialog-intro-again")).toBeDisabled();
    },
    absent: () => [],
  },
];

// constraint: 庭は WebGL で描くので、E2E の project garden と同じく、GPU に依らない SwiftShader で描かせる
test.use({
  colorScheme: "light",
  launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
});

test.beforeEach(() => test.slow());

for (const target of TARGETS) {
  for (const viewport of VIEWPORTS) {
    test(`${target.screenId} の ${target.stateId}（${viewport.name}）`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await target.open(page);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const height = target.fullPage
        ? Math.max(
            viewport.height,
            await page.evaluate(() => document.documentElement.scrollHeight),
          )
        : viewport.height;
      // constraint: 画面の高さを変えた直後は、薄墨の背景（100lvh）の高さが古いことがあるので、追い付いてから測る
      await page.setViewportSize({ width: viewport.width, height });
      const inkBackground = page.getByTestId("ink-background");
      if (await inkBackground.isVisible()) {
        await expect.poll(async () => (await inkBackground.boundingBox())?.height).toBe(height);
      }
      await target.settle?.(page);
      await captureScreenSnapshot(page, {
        screenId: target.screenId,
        stateId: target.stateId,
        viewport: { ...viewport, height },
        snapshotsDir: SNAPSHOTS_DIR,
        markdownPath: `${ROOT}${target.markdown}`,
        absent: target.absent(viewport.name),
        marked: true,
      });
    });
  }
}
