/**
 * 静的にビルドした Storybook の Story を 1 つずつ単体の URL で開き、
 * `capture-screen-snapshots.mts` で画面仕様のスナップショット（PNG と `.bounds.json`）を撮るヘルパーの雛形。
 * 検査では、撮り直した結果を保存済みのファイルとバイトで比べる。
 *
 * 利用者のリポジトリへ `capture-screen-snapshots.mts`、`element-locators.mts`、`screen-frontmatter.mts` と一緒に写して使う。
 * Story は、描画した要素に `data-screen-id` と `data-state-id` の属性を付ける。開いた Story が狙った状態かを、この属性で確かめる。
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  captureScreenSnapshot,
  type CapturedScreenSnapshot,
  type SnapshotPage,
  type SnapshotViewportOption,
} from "./capture-screen-snapshots.ts";

/** 1 つの Story を 1 つの幅で撮る組。`absent` はその状態で出ないはずの構成要素の名前。 */
export type StoryCaptureTarget = {
  storyId: string;
  screenId: string;
  stateId: string;
  viewport: SnapshotViewportOption;
  markdownPath: string;
  absent: readonly string[];
};

/** ヘルパーが使う Playwright の `Page` のメソッド。 */
export type StoryPage = {
  goto(url: string): Promise<unknown>;
  waitForSelector(
    selector: string,
    options: { state: "attached"; timeout: number },
  ): Promise<unknown>;
  evaluate(expression: string): Promise<unknown>;
} & SnapshotPage;

const RENDER_TIMEOUT_MS = 10_000;
const SNAPSHOT_FILE = /\.(png|bounds\.json)$/;

/**
 * Story 単体の表示の URL を作る。Storybook の画面の枠と操作のパネルを含まない。
 *
 * @param baseUrl - 静的にビルドした Storybook を配る URL
 * @param storyId - Story の ID（`index.json` の `id`）
 * @returns `iframe.html` の URL
 * @example
 * storyUrl("http://127.0.0.1:6006/", "screens-users--dialog-form");
 * // => "http://127.0.0.1:6006/iframe.html?viewMode=story&id=screens-users--dialog-form"
 */
export function storyUrl(baseUrl: string, storyId: string): string {
  const url = new URL("iframe.html", baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`);
  url.searchParams.set("viewMode", "story");
  url.searchParams.set("id", storyId);
  return url.toString();
}

/**
 * Story を開き、狙った画面と状態が描かれたのを確かめてから撮る。
 *
 * @param page - Playwright の Page
 * @param target - 撮る Story、画面 ID、状態 ID、幅、画面仕様の Markdown、出ないはずの要素
 * @param baseUrl - 静的にビルドした Storybook を配る URL
 * @param snapshotsDir - 書き出し先。`<snapshotsDir>/<画面 ID>/<状態 ID>.<幅の名前>.*` に書く
 * @returns 撮った結果
 * @throws {Error} Story が狙った画面と状態を描かなかったとき
 * @throws {ScreenSnapshotError} 構成要素が 0 件か複数か、探す途中で例外が出て、撮影を止めたとき
 * @example
 * await captureStory(page, target, "http://127.0.0.1:6006/", "docs/screens/_snapshots");
 * // => { pngPath: "docs/screens/_snapshots/user-list/initial.desktop.png", ... }
 */
export async function captureStory(
  page: StoryPage,
  target: StoryCaptureTarget,
  baseUrl: string,
  snapshotsDir: string,
): Promise<CapturedScreenSnapshot> {
  await page.setViewportSize({ width: target.viewport.width, height: target.viewport.height });
  await page.goto(storyUrl(baseUrl, target.storyId));
  const selector = `[data-screen-id="${target.screenId}"][data-state-id="${target.stateId}"]`;
  try {
    await page.waitForSelector(selector, { state: "attached", timeout: RENDER_TIMEOUT_MS });
  } catch {
    throw new Error(
      `Story ${target.storyId} は ${target.screenId} の状態 ${target.stateId} を描かなかった`,
    );
  }
  await page.evaluate("document.fonts.ready.then(() => undefined)");
  await page.evaluate(
    "document.activeElement instanceof HTMLElement && document.activeElement.blur()",
  );
  return captureScreenSnapshot(page, {
    screenId: target.screenId,
    stateId: target.stateId,
    viewport: target.viewport,
    snapshotsDir,
    markdownPath: target.markdownPath,
    absent: target.absent,
  });
}

/**
 * 撮り直したファイルと保存済みのファイルを比べ、ずれを 1 行ずつ返す。
 * `savedDir` の下の画像（`.png`）と座標（`.bounds.json`）を全て管理の対象にし、撮る組に無いものを古いファイルとして返す。
 * 撮る組が 1 つも無い画面のディレクトリの画像と座標と、`<stateId>.png` の短い名前の画像も古いファイルになる。
 * `.gitkeep` のような、画像と座標のどちらでもないファイルは見ない。
 *
 * @param savedDir - 保存済みのスナップショットのディレクトリ
 * @param freshDir - 撮り直したスナップショットのディレクトリ
 * @param targets - 撮り直した組
 * @returns ずれの説明。一致すれば空の配列
 * @example
 * compareStorySnapshots("docs/screens/_snapshots", ".ai-out/snapshots-check", targets);
 * // => ["user-list/initial.mobile.png: 撮り直した画像と一致しない"]
 */
export function compareStorySnapshots(
  savedDir: string,
  freshDir: string,
  targets: readonly StoryCaptureTarget[],
): string[] {
  const problems: string[] = [];
  const expected = new Map<string, Set<string>>();
  for (const target of targets) {
    const stem = `${target.stateId}.${target.viewport.name}`;
    const files = expected.get(target.screenId) ?? new Set<string>();
    expected.set(target.screenId, files);
    for (const [file, label] of [
      [`${stem}.png`, "画像"],
      [`${stem}.bounds.json`, "座標"],
    ] as const) {
      files.add(file);
      const rel = `${target.screenId}/${file}`;
      const saved = join(savedDir, target.screenId, file);
      const fresh = join(freshDir, target.screenId, file);
      if (!existsSync(fresh)) {
        problems.push(`${rel}: 撮り直せなかった`);
      } else if (!existsSync(saved)) {
        problems.push(`${rel}: 保存済みの${label}が無い`);
      } else if (!readFileSync(saved).equals(readFileSync(fresh))) {
        problems.push(`${rel}: 撮り直した${label}と一致しない`);
      }
    }
  }
  if (!existsSync(savedDir)) return problems;
  for (const entry of readdirSync(savedDir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    if (!entry.isDirectory()) {
      if (SNAPSHOT_FILE.test(entry.name)) problems.push(`${entry.name}: 撮る組に無い古いファイル`);
      continue;
    }
    const files = expected.get(entry.name);
    for (const file of readdirSync(join(savedDir, entry.name)).sort()) {
      if (SNAPSHOT_FILE.test(file) && files?.has(file) !== true)
        problems.push(`${entry.name}/${file}: 撮る組に無い古いファイル`);
    }
  }
  return problems;
}
