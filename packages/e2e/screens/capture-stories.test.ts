/**
 * capture-stories.mts の単体テスト。Playwright の代わりに、描いた状態と要素の矩形を返す偽の Page を使う。
 *
 * 実行: pnpm --filter @fukuemon/e2e test
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  DIALOG_SELECTOR as DIALOG_SCOPE_SELECTOR,
  isScreenSnapshotError,
  type SnapshotBoundingBox,
  type SnapshotLocator,
  type SnapshotScope,
} from "./capture-screen-snapshots.ts";
import {
  captureStory,
  compareStorySnapshots,
  storyUrl,
  type StoryCaptureTarget,
  type StoryPage,
} from "./capture-stories.ts";

type FakeBoxes = Record<string, SnapshotBoundingBox[]>;

/** `boxes` はページ全体で見つかる要素の矩形、`dialog` は見えているダイアログの中で見つかる要素の矩形。`dialog` を省くとダイアログは無い。 */
type FakeStory = {
  rendered: string | undefined;
  boxes: FakeBoxes;
  dialog?: FakeBoxes;
};

type FakeStoryPage = StoryPage & { visited: string[]; screenshots: string[] };

const DIALOG_BOX = { x: 16, y: 120, width: 343, height: 400 };

/** `boxes` の矩形を返す Scope を作る。`dialog` があれば、ダイアログのセレクターは `dialog` の矩形を中に持つダイアログを 1 つ返す。 */
function fakeScope(boxes: FakeBoxes, dialog?: FakeBoxes): SnapshotScope {
  const query = (selector: string): SnapshotLocator =>
    selector === DIALOG_SCOPE_SELECTOR && dialog !== undefined
      ? fakeLocator([DIALOG_BOX], fakeScope(dialog))
      : fakeLocator(boxes[selector] ?? []);
  return {
    locator: (selector) => query(selector),
    getByRole: (role, options) => query(`role:${role}:${options?.name ?? ""}`),
    getByLabel: (text) => query(`label:${text}`),
    getByPlaceholder: (text) => query(`placeholder:${text}`),
    getByText: (text) => query(`text:${text}`),
  };
}

function fakeLocator(
  boxes: SnapshotBoundingBox[],
  inner: SnapshotScope = fakeScope({}),
): SnapshotLocator {
  const item = (box: SnapshotBoundingBox | undefined): SnapshotLocator => ({
    ...inner,
    count: () => Promise.resolve(box === undefined ? 0 : 1),
    nth: () => item(box),
    isVisible: () => Promise.resolve(box !== undefined),
    boundingBox: () => Promise.resolve(box ?? null),
  });
  return {
    ...item(boxes[0]),
    count: () => Promise.resolve(boxes.length),
    nth: (index) => item(boxes[index]),
  };
}

function createFakeStoryPage(story: FakeStory): FakeStoryPage {
  const visited: string[] = [];
  const screenshots: string[] = [];
  return {
    ...fakeScope(story.boxes, story.dialog),
    visited,
    screenshots,
    setViewportSize: () => Promise.resolve(),
    goto: (url) => {
      visited.push(url);
      return Promise.resolve();
    },
    waitForSelector: (selector) =>
      story.rendered === selector ? Promise.resolve() : Promise.reject(new Error("timeout")),
    evaluate: () => Promise.resolve(),
    screenshot: (options) => {
      screenshots.push(options.path);
      writeFileSync(options.path, "png");
      return Promise.resolve();
    },
  };
}

const RENDERED_DIALOG = '[data-screen-id="user-create-dialog"][data-state-id="form"]';
const HEADING = '[data-element="ダイアログ見出し"]';
const BOX = { x: 32, y: 136, width: 311, height: 28 };
const OUTER_BOX = { x: 24, y: 16, width: 200, height: 28 };

function withTempDir(run: (dir: string) => Promise<void>): () => Promise<void> {
  return async () => {
    const dir = mkdtempSync(join(tmpdir(), "capture-stories-"));
    try {
      await run(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

function dialogTarget(dir: string): StoryCaptureTarget {
  const markdownPath = join(dir, "user-create-dialog.md");
  writeFileSync(
    markdownPath,
    [
      "---",
      "kind: dialog",
      "---",
      "",
      "## 構成要素",
      "",
      "| 構成要素 | 種別 | 要素 ID（data-testid） |",
      "| --- | --- | --- |",
      "| ダイアログ見出し | 表示 | |",
    ].join("\n"),
  );
  return {
    storyId: "screens-users--dialog-form",
    screenId: "user-create-dialog",
    stateId: "form",
    viewport: { name: "mobile", width: 375, height: 812 },
    markdownPath,
    absent: [],
  };
}

test("storyUrl は Storybook の枠を含まない iframe.html の URL を作る", () => {
  assert.equal(
    storyUrl("http://127.0.0.1:6006", "screens-users--dialog-form"),
    "http://127.0.0.1:6006/iframe.html?viewMode=story&id=screens-users--dialog-form",
  );
});

test(
  "captureStory は Story が狙った画面と状態を描いたときに、その Story の URL を開き、外側にある同じ名前の要素でなくダイアログの中の要素を撮る",
  withTempDir(async (dir) => {
    const page = createFakeStoryPage({
      rendered: RENDERED_DIALOG,
      boxes: { [HEADING]: [OUTER_BOX] },
      dialog: { [HEADING]: [BOX] },
    });

    const result = await captureStory(
      page,
      dialogTarget(dir),
      "http://127.0.0.1:6006/",
      join(dir, "out"),
    );

    assert.deepEqual(page.visited, [
      "http://127.0.0.1:6006/iframe.html?viewMode=story&id=screens-users--dialog-form",
    ]);
    assert.deepEqual(result.bounds, { ダイアログ見出し: [32, 136, 311, 28] });
    assert.equal(
      existsSync(join(dir, "out", "user-create-dialog", "form.mobile.bounds.json")),
      true,
    );
  }),
);

test(
  "captureStory は Story が狙った状態を描かなかったときに、書かずに Story と状態を示して止める",
  withTempDir(async (dir) => {
    const page = createFakeStoryPage({
      rendered: '[data-screen-id="user-create-dialog"][data-state-id="error"]',
      boxes: { [HEADING]: [BOX] },
    });

    await assert.rejects(
      captureStory(page, dialogTarget(dir), "http://127.0.0.1:6006/", join(dir, "out")),
      /screens-users--dialog-form は user-create-dialog の状態 form を描かなかった/,
    );
    assert.deepEqual(page.screenshots, []);
    assert.equal(existsSync(join(dir, "out")), false);
  }),
);

test(
  "captureStory はダイアログ見出しの候補が複数あるときに、書かずに止める",
  withTempDir(async (dir) => {
    const page = createFakeStoryPage({
      rendered: RENDERED_DIALOG,
      boxes: {},
      dialog: { [HEADING]: [BOX, { ...BOX, y: 24 }] },
    });

    await assert.rejects(
      captureStory(page, dialogTarget(dir), "http://127.0.0.1:6006/", join(dir, "out")),
      (error) => isScreenSnapshotError(error) && error.problems[0]?.reason === "ambiguous",
    );
    assert.deepEqual(page.screenshots, []);
  }),
);

test(
  "captureStory は見えているダイアログが無いときに、外側に同じ名前の要素があっても書かずに止める",
  withTempDir(async (dir) => {
    const page = createFakeStoryPage({
      rendered: RENDERED_DIALOG,
      boxes: { [HEADING]: [OUTER_BOX] },
    });

    await assert.rejects(
      captureStory(page, dialogTarget(dir), "http://127.0.0.1:6006/", join(dir, "out")),
      (error) => isScreenSnapshotError(error) && error.problems[0]?.reason === "scope",
    );
    assert.deepEqual(page.screenshots, []);
    assert.equal(existsSync(join(dir, "out")), false);
  }),
);

function writeSnapshot(dir: string, file: string, content: string): void {
  mkdirSync(join(dir, "user-create-dialog"), { recursive: true });
  writeFileSync(join(dir, "user-create-dialog", file), content);
}

test(
  "compareStorySnapshots は保存済みと撮り直しが一致すれば空の配列を返す",
  withTempDir((dir) => {
    const target = dialogTarget(dir);
    for (const side of ["saved", "fresh"]) {
      writeSnapshot(join(dir, side), "form.mobile.png", "png");
      writeSnapshot(join(dir, side), "form.mobile.bounds.json", "{}");
    }

    assert.deepEqual(compareStorySnapshots(join(dir, "saved"), join(dir, "fresh"), [target]), []);
    return Promise.resolve();
  }),
);

test(
  "compareStorySnapshots はバイトのずれ、保存済みが無いこと、撮る組に無い古いファイルを 1 行ずつ返す",
  withTempDir((dir) => {
    const target = dialogTarget(dir);
    writeSnapshot(join(dir, "saved"), "form.mobile.png", "old");
    writeSnapshot(join(dir, "saved"), "form.desktop.png", "stale");
    writeSnapshot(join(dir, "fresh"), "form.mobile.png", "new");
    writeSnapshot(join(dir, "fresh"), "form.mobile.bounds.json", "{}");

    assert.deepEqual(compareStorySnapshots(join(dir, "saved"), join(dir, "fresh"), [target]), [
      "user-create-dialog/form.mobile.png: 撮り直した画像と一致しない",
      "user-create-dialog/form.mobile.bounds.json: 保存済みの座標が無い",
      "user-create-dialog/form.desktop.png: 撮る組に無い古いファイル",
    ]);
    return Promise.resolve();
  }),
);

test(
  "compareStorySnapshots は撮る組から最後の組を消した画面と、snapshots_dir の直下や短い名前の画像と座標も古いファイルとして返し、.gitkeep などの画像と座標でないファイルは見ない",
  withTempDir((dir) => {
    const target = dialogTarget(dir);
    for (const side of ["saved", "fresh"]) {
      writeSnapshot(join(dir, side), "form.mobile.png", "png");
      writeSnapshot(join(dir, side), "form.mobile.bounds.json", "{}");
    }
    writeSnapshot(join(dir, "saved"), "form.png", "short");
    mkdirSync(join(dir, "saved", "user-list"), { recursive: true });
    writeFileSync(join(dir, "saved", "user-list", "empty.desktop.png"), "png");
    writeFileSync(join(dir, "saved", "stray.png"), "png");
    writeFileSync(join(dir, "saved", ".gitkeep"), "");
    writeFileSync(join(dir, "saved", "user-list", ".gitkeep"), "");
    writeFileSync(join(dir, "saved", "user-list", "notes.md"), "x");

    assert.deepEqual(compareStorySnapshots(join(dir, "saved"), join(dir, "fresh"), [target]), [
      "stray.png: 撮る組に無い古いファイル",
      "user-create-dialog/form.png: 撮る組に無い古いファイル",
      "user-list/empty.desktop.png: 撮る組に無い古いファイル",
    ]);
    return Promise.resolve();
  }),
);

test(
  "compareStorySnapshots は撮り直せなかった組を示す",
  withTempDir((dir) => {
    const target = dialogTarget(dir);
    writeSnapshot(join(dir, "saved"), "form.mobile.png", "png");
    writeSnapshot(join(dir, "saved"), "form.mobile.bounds.json", "{}");

    assert.deepEqual(compareStorySnapshots(join(dir, "saved"), join(dir, "fresh"), [target]), [
      "user-create-dialog/form.mobile.png: 撮り直せなかった",
      "user-create-dialog/form.mobile.bounds.json: 撮り直せなかった",
    ]);
    return Promise.resolve();
  }),
);
