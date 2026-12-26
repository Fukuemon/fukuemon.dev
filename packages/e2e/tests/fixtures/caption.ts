import { test, type Page } from "@playwright/test";

/** 字幕のバナーの位置。判定する要素にバナーが重なるときは bottom にする */
export type Position = "top" | "bottom";

// similarity-ignore: packages/ui/e2e/fixtures/caption.ts と同じスキルの写しで、直したときは両方を直す
type Kind = { label: string; color: string };

const PRECONDITION: Kind = { label: "前提", color: "#546e7a" };
const ACTION: Kind = { label: "操作", color: "#1565c0" };
const ASSERTION: Kind = { label: "判定", color: "#2e7d32" };
const KINDS: Record<string, Kind> = { 前提: PRECONDITION, もし: ACTION, ならば: ASSERTION };
/** 「かつ」「しかし」は同じテストの前の文の種類を引き継ぐ。先頭の語が無い文（PR/MR の観点の文など）は、step なら操作、check なら判定にする。 */
const CONTINUES = ["かつ", "しかし"];
let last = { testId: "", kind: PRECONDITION };

/** 字幕の上の行に出す、どのテストをどのバージョンで撮ったか。バージョンは撮影の config の metadata.variant で、無ければ project の名前にする。 */
const subject = () => {
  const { title, project, config } = test.info();
  return `${title} / ${config.metadata["variant"] ?? project.name}`;
};

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * 字幕バナーの HTML を組む。半角・全角の空白で区切った先頭の語で種別を判定する。
 * 下の画面が見えるよう背景だけを透かしてぼかし、画面の文字が字幕の文字に重ならないようにする。文字まで薄くする `opacity` は使わない。
 * 判定する要素に被るときは `position` を変える。
 */
const banner = (text: string, position: Position, fallback: Kind) => {
  const { testId } = test.info();
  const [word = ""] = text.split(/[ \u3000]/);
  const kind =
    KINDS[word] ?? (CONTINUES.includes(word) && last.testId === testId ? last.kind : fallback);
  last = { testId, kind };
  return `<div style="position:absolute;left:0;right:0;${position}:0;display:flex;align-items:stretch;font:18px/1.5 sans-serif;color:#fff;background:rgba(32,33,36,.6);backdrop-filter:blur(6px);text-shadow:0 1px 2px #000">
  <div style="display:flex;align-items:center;padding:0 16px;background:${kind.color};font-weight:bold;text-shadow:none">${kind.label}</div>
  <div style="padding:6px 16px"><div style="font-size:13px;color:#bdc1c6">${escape(subject())}</div><div style="white-space:pre-line">${escape(text)}</div></div>
</div>`;
};

/** 撮影の config（metadata.capture）で実行するときだけ、step の間 text をバナーに出す。E2E では test.step と同じ。 */
const captioned = (
  page: Page,
  text: string,
  position: Position,
  fallback: Kind,
  body: () => Promise<void>,
) =>
  test.step(text, async () => {
    if (!test.info().config.metadata["capture"]) return body();
    const overlay = await page.screencast.showOverlay(banner(text, position, fallback));
    try {
      await body();
    } finally {
      await overlay.dispose();
    }
  });

/**
 * 何を確認する録画かを画面中央のカードで `ms` だけ出す。最初の画面を開いた後に 1 度呼ぶ。
 * 撮影の config で実行するときだけ出して止まり、E2E では何もしない。
 * スキルの `scripts/collect.mts` がカードが出る前を切り落とし、カードを録画の最初のフレームと再生前のサムネイルにする。
 * 見る人は再生の前に観点を読めるため、再生の後に出す時間は短くしている。
 * カード左上の 16px のマーカー（`#f0f`）は、`collect.mts` がカードの出ている間を見つけるためのもの。これを消すと、`collect.mts` は切り落とさずに mp4 にする。
 *
 * @param page - Playwright の Page
 * @param text - カードに出す確認観点の文
 * @param ms - カードを表示して待つ時間（ms）。省くと 1000
 * @example
 * await intro(page, "検索欄で絞り込むと該当行だけが残る");
 */
export const intro = async (page: Page, text: string, ms = 1_000) => {
  if (!test.info().config.metadata["capture"]) return;
  const overlay = await page.screencast
    .showOverlay(`<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(32,33,36,.45);backdrop-filter:blur(4px);font-family:sans-serif">
  <div style="position:absolute;left:0;top:0;width:16px;height:16px;background:#f0f"></div>
  <div style="max-width:min(760px,80%);background:#fff;color:#202124;border-radius:12px;border-top:8px solid #1565c0;box-shadow:0 12px 40px rgba(0,0,0,.35);padding:28px 36px">
    <div style="font-size:15px;font-weight:bold;color:#1565c0;letter-spacing:.05em">この録画で確認する観点</div>
    <div style="margin-top:12px;font-size:28px;line-height:1.5;font-weight:bold;white-space:pre-line">${escape(text)}</div>
    <div style="margin-top:20px;padding-top:12px;border-top:1px solid #dadce0;font-size:14px;color:#5f6368">${escape(subject())}</div>
  </div>
</div>`);
  await page.waitForTimeout(ms);
  await overlay.dispose();
};

/**
 * 前提と操作のステップを実行する。操作前の一時停止は、撮影の config の `show.actions` が入れる。
 *
 * @param page - Playwright の Page
 * @param text - 字幕に出す前提または操作の文
 * @param body - ステップの中で実行する処理
 * @param options - 字幕の表示位置。省くと `"top"`
 * @returns `body` の完了を待つ Promise
 * @example
 * await step(page, "もし 保存ボタンを押す", async () => {
 *   await page.getByTestId("save-button").click();
 * });
 */
export const step = (
  page: Page,
  text: string,
  body: () => Promise<void>,
  { position = "top" }: { position?: Position } = {},
) => captioned(page, text, position, ACTION, body);

/**
 * 判定のステップを実行する。`assert` が通った後、撮影するときだけ字幕を読める時間だけ一時停止し、静止画を「判定: <文>」の名前で report に添付する。
 * 判定の step は操作を持たず `show.actions` の一時停止が入らないため、ここで一時停止する。
 * スキルの `scripts/collect.mts` が添付の順に `check-<番号>.png` としてエビデンスのフォルダに書く。改修前と改修後の同じ番号の静止画を並べて比べられる。
 *
 * @param page - Playwright の Page
 * @param text - 字幕と添付名に使う判定の文
 * @param assert - 期待結果を確認する処理
 * @param options - 字幕の表示位置。省くと `"top"`
 * @returns 確認と撮影の完了を待つ Promise
 * @example
 * await check(page, "ならば 保存完了の通知が出る", async () => {
 *   await expect(page.getByTestId("saved-notice")).toBeVisible();
 * });
 */
// similarity-ignore: packages/ui/e2e/fixtures/caption.ts と同じスキルの写し
export const check = (
  page: Page,
  text: string,
  assert: () => Promise<void>,
  { position = "top" }: { position?: Position } = {},
) =>
  captioned(page, text, position, ASSERTION, async () => {
    await assert();
    const info = test.info();
    if (!info.config.metadata["capture"]) return;
    await page.waitForTimeout(1_500);
    const body = await page.screenshot();
    await info.attach(`判定: ${text}`, { body, contentType: "image/png" });
  });
