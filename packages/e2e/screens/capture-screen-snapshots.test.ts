/**
 * capture-screen-snapshots.mts の単体テスト。Playwright の代わりに、セレクターごとに矩形を返す偽の Page を使う。
 *
 * 実行: pnpm --filter @fukuemon/e2e test
 */
import assert from "node:assert/strict";
import fs, {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { syncBuiltinESMExports } from "node:module";
import { basename, dirname, join } from "node:path";
import { mock, test } from "node:test";
import {
  buildCandidateLocators,
  buildSnapshotMarkers,
  captureScreenSnapshot,
  type CaptureScreenSnapshotOptions,
  findAbsentElements,
  parseElementsFromScreenMarkdown,
  isScreenSnapshotError,
  type ScreenKind,
  type ScreenSnapshotError,
  toTestIdSelector,
  type SnapshotBoundingBox,
  type SnapshotLocator,
  type SnapshotPage,
  type SnapshotScope,
} from "./capture-screen-snapshots.ts";

type FakeTarget = {
  box: SnapshotBoundingBox | null;
  visible?: boolean;
  throws?: boolean;
  opacity?: number;
  /** 指定すると、`evaluate` は渡された関数をこの代役の要素に対して実行する */
  element?: object;
};

type FakeTargets = Record<string, FakeTarget | FakeTarget[]>;

type FakePage = SnapshotPage & { queries: string[]; screenshots: string[] };

const DIALOG = 'locator:[role="dialog"], [role="alertdialog"], dialog[open]';

/** `prefix` の下で探す Scope を作る。キーは `<prefix> > <探し方>` で、`prefix` が空なら `<探し方>` だけにする。 */
function fakeScope(prefix: string, query: (key: string) => SnapshotLocator): SnapshotScope {
  const key = (part: string): string => (prefix.length === 0 ? part : `${prefix} > ${part}`);
  return {
    locator: (selector) => query(key(`locator:${selector}`)),
    getByRole: (role, options) => query(key(`role:${role}:${options?.name ?? ""}`)),
    getByLabel: (text) => query(key(`label:${text}`)),
    getByPlaceholder: (text) => query(key(`placeholder:${text}`)),
    getByText: (text) => query(key(`text:${text}`)),
  };
}

function createFakePage(targets: FakeTargets): FakePage {
  const queries: string[] = [];
  const screenshots: string[] = [];
  const item = (key: string, target: FakeTarget | undefined): SnapshotLocator => ({
    ...fakeScope(key, query),
    count: () => Promise.resolve(target === undefined ? 0 : 1),
    nth: () => item(key, target),
    isVisible: () => {
      if (target?.throws === true) return Promise.reject(new Error("detached"));
      return Promise.resolve(target !== undefined && target.visible !== false);
    },
    boundingBox: () => Promise.resolve(target?.box ?? null),
    evaluate: (pageFunction) => {
      const element = target?.element;
      if (element === undefined) return Promise.resolve(target?.opacity ?? 1);
      return Promise.resolve(Number(Reflect.apply(pageFunction, undefined, [element])));
    },
  });
  function query(key: string): SnapshotLocator {
    queries.push(key);
    const entry = targets[key];
    const items = entry === undefined ? [] : Array.isArray(entry) ? entry : [entry];
    return {
      ...item(key, items[0]),
      count: () => Promise.resolve(items.length),
      nth: (index) => item(key, items[index]),
    };
  }
  return {
    ...fakeScope("", query),
    queries,
    screenshots,
    setViewportSize: () => Promise.resolve(),
    screenshot: (options) => {
      screenshots.push(options.path);
      writeFileSync(options.path, "png");
      return Promise.resolve();
    },
  };
}

const VIEWPORT = { name: "xl", width: 1440, height: 900 };

function withTempDir(run: (dir: string) => Promise<void>): () => Promise<void> {
  return async () => {
    const dir = mkdtempSync(join(tmpdir(), "capture-screen-"));
    try {
      await run(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

/** `snapshotsDir` を除いた撮影の options。合併型の枝ごとに除き、`markdownPath` と `screenKind` の組み合わせの制約を残す。 */
type OptionsWithoutDir = CaptureScreenSnapshotOptions extends infer T
  ? T extends CaptureScreenSnapshotOptions
    ? Omit<T, "snapshotsDir">
    : never
  : never;

/** 撮影を止め、PNG も `.bounds.json` も書かなかったことを確かめ、投げた誤りを返す。 */
async function assertStopped(
  page: FakePage,
  dir: string,
  options: OptionsWithoutDir,
): Promise<ScreenSnapshotError> {
  let thrown: unknown;
  await assert.rejects(
    captureScreenSnapshot(page, { ...options, snapshotsDir: dir }),
    (error: unknown) => {
      thrown = error;
      return isScreenSnapshotError(error);
    },
  );
  assert.deepEqual(page.screenshots, []);
  assert.equal(existsSync(join(dir, options.screenId)), false);
  assert.ok(isScreenSnapshotError(thrown));
  return thrown;
}

test("parseElementsFromScreenMarkdown は構成要素の表の行を読み、testid のバッククォートを外す", () => {
  const markdown = [
    "## 構成要素",
    "",
    "<!-- screens:elements:start（生成） -->",
    "| 構成要素 | 種別 | 要素 ID（data-testid） |",
    "| --- | --- | --- |",
    "| 画面見出し | 表示 | |",
    "| 検索欄 | 入力 | `list-search` |",
    "<!-- screens:elements:end -->",
    "",
    "## 未確認事項",
    "",
    "| a | b | c | d |",
    "| --- | --- | --- | --- |",
    "| 外 | 表示 | | |",
  ].join("\n");

  assert.deepEqual(parseElementsFromScreenMarkdown(markdown), [
    { name: "画面見出し", kind: "表示", number: "1" },
    { name: "検索欄", kind: "入力", testid: "list-search", number: "2" },
  ]);
});

test("buildCandidateLocators は testid がある要素を testid だけで探し、ロールと文言には落とさない", () => {
  const page = createFakePage({});
  const locators = buildCandidateLocators(page, {
    name: "「新規作成」ボタン",
    kind: "操作",
    testid: "list-create",
  });

  assert.equal(locators.length, 1);
  assert.deepEqual(page.queries, ['locator:[data-testid="list-create"]']);
});

test("buildCandidateLocators は data-element を先に探し、名前を付けない見出しの探し方を使わない", () => {
  const page = createFakePage({});
  buildCandidateLocators(page, { name: "画面見出し", kind: "表示" });
  buildCandidateLocators(page, { name: "「保存しました」", kind: "表示" });

  assert.deepEqual(page.queries, [
    'locator:[data-element="画面見出し"]',
    "role:heading:画面見出し",
    'locator:[data-element="「保存しました」"]',
    "text:保存しました",
  ]);
});

test("toTestIdSelector は動的な部分を前後の固定の部分の一致に置き換える", () => {
  assert.equal(toTestIdSelector('a"b'), '[data-testid="a\\"b"]');
  assert.equal(toTestIdSelector("user-row-{id}"), '[data-testid^="user-row-"]');
  assert.equal(toTestIdSelector("{id}-row"), '[data-testid$="-row"]');
  assert.equal(
    toTestIdSelector("row-{id}-cell-{col}-x"),
    '[data-testid^="row-"][data-testid*="-cell-"][data-testid$="-x"]',
  );
  assert.equal(toTestIdSelector("{id}"), "[data-testid]");
});

test(
  "captureScreenSnapshot は見つかった要素の座標を書き出し、absent の要素で見つからないものを missing で返す",
  withTempDir(async (dir) => {
    const page = createFakePage({
      'locator:[data-testid="list-search"]': {
        box: { x: 10.4, y: 20.6, width: 300.2, height: 40 },
      },
      "role:heading:画面見出し": { box: { x: 0, y: 0, width: 200, height: 32 } },
      'locator:[data-testid="list-hidden"]': {
        box: { x: 0, y: 0, width: 10, height: 10 },
        visible: false,
      },
      'locator:[data-testid="list-zero"]': { box: { x: 0, y: 0, width: 0, height: 10 } },
      "role:button:削除": { box: { x: 1, y: 1, width: 1, height: 1 } },
    });

    const result = await captureScreenSnapshot(page, {
      screenId: "sample-list",
      stateId: "initial",
      viewport: VIEWPORT,
      screenKind: "screen",
      snapshotsDir: dir,
      elements: [
        { name: "画面見出し", kind: "表示" },
        { name: "検索欄", kind: "入力", testid: "list-search" },
        { name: "隠れた欄", kind: "入力", testid: "list-hidden" },
        { name: "幅の無い欄", kind: "入力", testid: "list-zero" },
        { name: "「削除」ボタン", kind: "操作", testid: "list-delete" },
      ],
      absent: ["隠れた欄", "幅の無い欄", "「削除」ボタン"],
    });

    assert.deepEqual(result.bounds, { 画面見出し: [0, 0, 200, 32], 検索欄: [10, 21, 300, 40] });
    assert.deepEqual(result.missing, ["隠れた欄", "幅の無い欄", "「削除」ボタン"]);
    assert.equal(result.pngPath, join(dir, "sample-list", "initial.xl.png"));
    assert.deepEqual(
      page.screenshots.map((path) => basename(path)),
      ["initial.xl.png"],
    );
    assert.equal(readFileSync(result.pngPath, "utf8"), "png");
    for (const shotPath of page.screenshots) {
      assert.equal(existsSync(dirname(shotPath)), false);
    }

    const written: unknown = JSON.parse(readFileSync(result.boundsPath, "utf8"));
    assert.deepEqual(written, { viewport: VIEWPORT, bounds: result.bounds });
  }),
);

const LIST_HEADING = { box: { x: 16, y: 24, width: 120, height: 24 } };
const DIALOG_HEADING = { box: { x: 32, y: 136, width: 140, height: 20 } };
const DIALOG_BOX = { box: { x: 24, y: 120, width: 320, height: 240 } };
const DIALOG_SCREEN_KIND: ScreenKind = "dialog";
const DIALOG_ELEMENTS = [{ name: "ダイアログ見出し", kind: "表示" }];
const DIALOG_OPTIONS = {
  screenId: "user-create-dialog",
  stateId: "form",
  viewport: VIEWPORT,
  elements: DIALOG_ELEMENTS,
  screenKind: DIALOG_SCREEN_KIND,
  absent: [],
};

test(
  "captureScreenSnapshot はダイアログに h2 が無いとき、背後の一覧の見出しを採らずに撮影を止める",
  withTempDir(async (dir) => {
    const page = createFakePage({
      [DIALOG]: DIALOG_BOX,
      "role:heading:ダイアログ見出し": LIST_HEADING,
    });

    const error = await assertStopped(page, dir, DIALOG_OPTIONS);

    assert.deepEqual(error.problems, [{ name: "ダイアログ見出し", count: 0, reason: "missing" }]);
    assert.match(error.message, /user-create-dialog の状態 form（xl）/);
    assert.ok(page.queries.includes(`${DIALOG} > role:heading:ダイアログ見出し`));
    assert.ok(!page.queries.includes("role:heading:ダイアログ見出し"));
  }),
);

for (const kindLine of ['kind: "dialog"', "kind: 'dialog'", "kind : dialog"]) {
  test(
    `captureScreenSnapshot は screenKind を省くと、frontmatter の「${kindLine}」を仕様の解析と同じく dialog と読み、ダイアログの中だけで探す`,
    withTempDir(async (dir) => {
      const markdownPath = join(dir, "user-create-dialog.md");
      writeFileSync(
        markdownPath,
        ["---", "id: user-create-dialog", kindLine, "---", "", "# 利用者の登録", ""].join("\n"),
      );
      const page = createFakePage({
        [DIALOG]: DIALOG_BOX,
        "role:heading:ダイアログ見出し": LIST_HEADING,
      });
      const { screenKind: _omitted, ...withoutKind } = DIALOG_OPTIONS;

      const error = await assertStopped(page, dir, { ...withoutKind, markdownPath });

      assert.deepEqual(error.problems, [{ name: "ダイアログ見出し", count: 0, reason: "missing" }]);
      assert.ok(page.queries.includes(`${DIALOG} > role:heading:ダイアログ見出し`));
      assert.ok(!page.queries.includes("role:heading:ダイアログ見出し"));
    }),
  );
}

const KIND_CASES = [
  {
    title: "frontmatter に kind の行が無い",
    frontmatter: ["id: user-create-dialog"],
    detail: "frontmatter の kind を読めない",
  },
  { title: "kind の値が空", frontmatter: ["kind:"], detail: "frontmatter の kind を読めない" },
  {
    title: "frontmatter の終わりの行が無い",
    frontmatter: ["kind: dialog", "# 利用者の登録"],
    close: false,
    detail: "frontmatter の kind を読めない",
  },
  {
    title: "kind が screen、dialog、layout 以外の値",
    frontmatter: ["kind: modal"],
    detail: "kind の値「modal」は screen、dialog、layout のどれでもない",
  },
];

for (const kindCase of KIND_CASES) {
  test(
    `captureScreenSnapshot は screenKind を省き、${kindCase.title}とき、screen として探さずに撮影を止める`,
    withTempDir(async (dir) => {
      const markdownPath = join(dir, "user-create-dialog.md");
      const closing = kindCase.close === false ? [] : ["---"];
      writeFileSync(
        markdownPath,
        ["---", ...kindCase.frontmatter, ...closing, "", "# 利用者の登録", ""].join("\n"),
      );
      const page = createFakePage({ "role:heading:ダイアログ見出し": LIST_HEADING });
      const { screenKind: _omitted, ...withoutKind } = DIALOG_OPTIONS;

      const error = await assertStopped(page, dir, { ...withoutKind, markdownPath });

      assert.deepEqual(error.problems, [
        { name: "kind", count: 0, reason: "kind", detail: kindCase.detail },
      ]);
      assert.match(error.message, /kind: 画面の種別を決められない/);
      assert.deepEqual(page.queries, []);
    }),
  );
}

/** 型を外れた JavaScript の呼び出しを再現するため、型を確かめずに options として扱う。 */
function isUncheckedOptions(value: object): value is OptionsWithoutDir {
  return "screenId" in value;
}

test(
  "captureScreenSnapshot は型を外れて markdownPath も screenKind も渡されないと、screen として探さずに撮影を止める",
  withTempDir(async (dir) => {
    const page = createFakePage({ "role:heading:ダイアログ見出し": LIST_HEADING });
    const { screenKind: _omitted, ...untyped } = DIALOG_OPTIONS;
    assert.ok(isUncheckedOptions(untyped));

    const error = await assertStopped(page, dir, untyped);

    assert.deepEqual(error.problems, [
      {
        name: "kind",
        count: 0,
        reason: "kind",
        detail: "markdownPath も screenKind も渡していない",
      },
    ]);
    assert.deepEqual(page.queries, []);
  }),
);

test(
  "captureScreenSnapshot は型を外れた screenKind の値を渡されると、撮影を止める",
  withTempDir(async (dir) => {
    const page = createFakePage({ "role:heading:ダイアログ見出し": LIST_HEADING });
    const untyped = { ...DIALOG_OPTIONS, screenKind: "modal" };
    assert.ok(isUncheckedOptions(untyped));

    const error = await assertStopped(page, dir, untyped);

    assert.deepEqual(error.problems, [
      {
        name: "kind",
        count: 0,
        reason: "kind",
        detail: "screenKind の値「modal」は screen、dialog、layout のどれでもない",
      },
    ]);
  }),
);

const KIND_WITH_SCREEN_KIND_CASES = [
  {
    title: "kind の行が無い",
    frontmatter: ["id: user-create-dialog"],
    detail: "frontmatter の kind を読めない",
  },
  {
    title: "kind が不正な値",
    frontmatter: ["kind: modal"],
    detail: "kind の値「modal」は screen、dialog、layout のどれでもない",
  },
  {
    title: "kind が dialog",
    frontmatter: ["kind: dialog"],
    detail: "screenKind「screen」が frontmatter の kind「dialog」と違う",
  },
];

for (const kindCase of KIND_WITH_SCREEN_KIND_CASES) {
  test(
    `captureScreenSnapshot は markdownPath と screenKind の screen を両方渡しても、${kindCase.title}なら探さずに撮影を止める`,
    withTempDir(async (dir) => {
      const markdownPath = join(dir, "user-create-dialog.md");
      writeFileSync(
        markdownPath,
        ["---", ...kindCase.frontmatter, "---", "", "# 利用者の登録", ""].join("\n"),
      );
      const page = createFakePage({ "role:heading:ダイアログ見出し": LIST_HEADING });

      const error = await assertStopped(page, dir, {
        ...DIALOG_OPTIONS,
        screenKind: "screen",
        markdownPath,
      });

      assert.deepEqual(error.problems, [
        { name: "kind", count: 0, reason: "kind", detail: kindCase.detail },
      ]);
      assert.deepEqual(page.queries, []);
    }),
  );
}

test(
  "captureScreenSnapshot は data-element が DOM にあって隠れているとき、見えている別の見出しが 1 件でも採らずに撮影を止める",
  withTempDir(async (dir) => {
    const page = createFakePage({
      'locator:[data-element="ダイアログ見出し"]': { ...DIALOG_HEADING, visible: false },
      "role:heading:ダイアログ見出し": LIST_HEADING,
      "role:heading:": LIST_HEADING,
    });

    const error = await assertStopped(page, dir, { ...DIALOG_OPTIONS, screenKind: "screen" });

    assert.deepEqual(error.problems, [{ name: "ダイアログ見出し", count: 0, reason: "missing" }]);
    assert.ok(!page.queries.some((key) => key.includes("role:heading")));
  }),
);

test(
  "captureScreenSnapshot は正しい見出しと同じ矩形の別の要素しか無いとき、矩形が一致しても採らずに撮影を止める",
  withTempDir(async (dir) => {
    const page = createFakePage({
      [DIALOG]: DIALOG_BOX,
      "role:heading:": DIALOG_HEADING,
      "role:heading:ダイアログ見出し": DIALOG_HEADING,
      [`${DIALOG} > text:ダイアログ見出し`]: DIALOG_HEADING,
    });

    const error = await assertStopped(page, dir, DIALOG_OPTIONS);

    assert.deepEqual(error.problems, [{ name: "ダイアログ見出し", count: 0, reason: "missing" }]);
  }),
);

test(
  "captureScreenSnapshot は data-element を付けた見出しを、ロールで探す前に 1 件で選ぶ",
  withTempDir(async (dir) => {
    const page = createFakePage({
      [DIALOG]: DIALOG_BOX,
      [`${DIALOG} > locator:[data-element="ダイアログ見出し"]`]: DIALOG_HEADING,
      "role:heading:": [LIST_HEADING, DIALOG_HEADING],
    });

    const result = await captureScreenSnapshot(page, { ...DIALOG_OPTIONS, snapshotsDir: dir });

    assert.deepEqual(result.bounds, { ダイアログ見出し: [32, 136, 140, 20] });
  }),
);

test(
  "captureScreenSnapshot は見えているダイアログが 2 つあると、どこで探すかを決められないので撮影を止める",
  withTempDir(async (dir) => {
    const page = createFakePage({ [DIALOG]: [DIALOG_BOX, DIALOG_BOX] });

    const error = await assertStopped(page, dir, DIALOG_OPTIONS);

    assert.equal(error.problems[0]?.reason, "scope");
    assert.match(error.message, /見えているダイアログが 2 件ある/);
  }),
);

test(
  "captureScreenSnapshot は kind が dialog の画面でダイアログが見えていないと、画面全体を探さずに撮影を止める",
  withTempDir(async (dir) => {
    const page = createFakePage({
      [`locator:[data-element="ダイアログ見出し"]`]: LIST_HEADING,
      "role:heading:": [LIST_HEADING],
    });

    const error = await assertStopped(page, dir, DIALOG_OPTIONS);

    assert.deepEqual(error.problems, [
      { name: "ダイアログ", count: 0, reason: "scope", detail: "見えているダイアログが無い" },
    ]);
    assert.match(
      error.message,
      new RegExp(`${DIALOG_OPTIONS.screenId} の状態 ${DIALOG_OPTIONS.stateId}`),
    );
    assert.match(error.message, /ダイアログ: 探す範囲を決められない（見えているダイアログが無い）/);
  }),
);

test(
  "captureScreenSnapshot は構成要素が 0 件でも、見えているダイアログが 2 つあれば撮影を止める",
  withTempDir(async (dir) => {
    const page = createFakePage({ [DIALOG]: [DIALOG_BOX, DIALOG_BOX] });

    const error = await assertStopped(page, dir, { ...DIALOG_OPTIONS, elements: [] });

    assert.deepEqual(error.problems, [
      { name: "ダイアログ", count: 0, reason: "scope", detail: "見えているダイアログが 2 件ある" },
    ]);
    assert.match(
      error.message,
      /ダイアログ: 探す範囲を決められない（見えているダイアログが 2 件ある）/,
    );
  }),
);

test(
  "captureScreenSnapshot はダイアログが見えているとき、外側だけにある data-element を採らずに撮影を止める",
  withTempDir(async (dir) => {
    const page = createFakePage({
      [DIALOG]: DIALOG_BOX,
      'locator:[data-element="ダイアログ見出し"]': LIST_HEADING,
    });

    const error = await assertStopped(page, dir, DIALOG_OPTIONS);

    assert.deepEqual(error.problems, [{ name: "ダイアログ見出し", count: 0, reason: "missing" }]);
    assert.ok(page.queries.includes(`${DIALOG} > locator:[data-element="ダイアログ見出し"]`));
    assert.ok(!page.queries.includes('locator:[data-element="ダイアログ見出し"]'));
  }),
);

test(
  "captureScreenSnapshot はダイアログが見えているとき、外側だけにある testid を採らずに撮影を止める",
  withTempDir(async (dir) => {
    const page = createFakePage({
      [DIALOG]: DIALOG_BOX,
      'locator:[data-testid="dialog-title"]': LIST_HEADING,
    });

    const error = await assertStopped(page, dir, {
      ...DIALOG_OPTIONS,
      elements: [{ name: "ダイアログ見出し", kind: "表示", testid: "dialog-title" }],
    });

    assert.deepEqual(error.problems, [{ name: "ダイアログ見出し", count: 0, reason: "missing" }]);
    assert.ok(page.queries.includes(`${DIALOG} > locator:[data-testid="dialog-title"]`));
    assert.ok(!page.queries.includes('locator:[data-testid="dialog-title"]'));
  }),
);

const ROW_ELEMENTS = [
  { name: "「利用者を登録」ボタン", kind: "操作", testid: "list-create" },
  { name: "利用者の行", kind: "表示", testid: "user-row-{id}" },
];

test(
  "captureScreenSnapshot は見えている候補だけを数え、動的な要素 ID が 2 件以上なら DOM の順で先頭の要素を撮る",
  withTempDir(async (dir) => {
    const page = createFakePage({
      'locator:[data-testid="list-create"]': [
        { box: { x: 1, y: 1, width: 9, height: 9 }, visible: false },
        { box: { x: 5, y: 6, width: 7, height: 8 } },
      ],
      'locator:[data-testid^="user-row-"]': [
        { box: { x: 0, y: 10, width: 50, height: 10 }, visible: false },
        { box: { x: 0, y: 20, width: 50, height: 10 } },
        { box: { x: 0, y: 30, width: 50, height: 10 } },
      ],
    });

    const result = await captureScreenSnapshot(page, {
      screenId: "user-list",
      stateId: "initial",
      viewport: VIEWPORT,
      screenKind: "screen",
      snapshotsDir: dir,
      elements: ROW_ELEMENTS,
      absent: [],
    });

    assert.deepEqual(result.bounds, {
      "「利用者を登録」ボタン": [5, 6, 7, 8],
      利用者の行: [0, 20, 50, 10],
    });
  }),
);

test(
  "captureScreenSnapshot は動的でない要素 ID が 2 件以上あると撮影を止める",
  withTempDir(async (dir) => {
    const page = createFakePage({
      'locator:[data-testid="list-create"]': [
        { box: { x: 1, y: 1, width: 9, height: 9 } },
        { box: { x: 5, y: 6, width: 7, height: 8 } },
      ],
      'locator:[data-testid^="user-row-"]': { box: { x: 0, y: 20, width: 50, height: 10 } },
    });

    const error = await assertStopped(page, dir, {
      screenId: "user-list",
      stateId: "initial",
      viewport: VIEWPORT,
      screenKind: "screen",
      elements: ROW_ELEMENTS,
      absent: [],
    });

    assert.deepEqual(error.problems, [
      { name: "「利用者を登録」ボタン", count: 2, reason: "ambiguous" },
    ]);
  }),
);

test(
  "captureScreenSnapshot は kind が screen の画面では、ダイアログが開いていても探す範囲を限らない",
  withTempDir(async (dir) => {
    const page = createFakePage({
      [DIALOG]: [DIALOG_BOX, DIALOG_BOX],
      "role:heading:ダイアログ見出し": LIST_HEADING,
    });

    const result = await captureScreenSnapshot(page, {
      ...DIALOG_OPTIONS,
      screenKind: "screen",
      snapshotsDir: dir,
    });

    assert.deepEqual(result.bounds, { ダイアログ見出し: [16, 24, 120, 24] });
    assert.ok(!page.queries.includes(DIALOG));
  }),
);

test(
  "captureScreenSnapshot は 0 件の要素、出ないはずなのに出た要素、表に無い absent の名前で撮影を止める",
  withTempDir(async (dir) => {
    const page = createFakePage({
      'locator:[data-testid="list-table"]': { box: { x: 0, y: 0, width: 10, height: 10 } },
    });

    const error = await assertStopped(page, dir, {
      screenId: "user-list",
      stateId: "empty",
      viewport: VIEWPORT,
      screenKind: "screen",
      elements: [
        { name: "利用者テーブル", kind: "表示", testid: "list-table" },
        { name: "空状態メッセージ", kind: "表示", testid: "list-empty" },
      ],
      absent: ["利用者テーブル", "空の表"],
    });

    assert.deepEqual(error.problems, [
      { name: "空の表", count: 0, reason: "unknown-absent" },
      { name: "利用者テーブル", count: 1, reason: "unexpected" },
      { name: "空状態メッセージ", count: 0, reason: "missing" },
    ]);
    assert.match(error.message, /空の表: absent に渡した名前が構成要素の表に無い/);
  }),
);

test(
  "captureScreenSnapshot は要素を探す途中の例外を握りつぶさず、状態と要素名を付けて撮影を止める",
  withTempDir(async (dir) => {
    const page = createFakePage({
      'locator:[data-testid="list-search"]': { box: { x: 1, y: 2, width: 3, height: 4 } },
      'locator:[data-testid="list-broken"]': [
        { box: { x: 0, y: 0, width: 5, height: 5 } },
        { box: null, throws: true },
      ],
    });

    const error = await assertStopped(page, dir, {
      screenId: "sample-list",
      stateId: "initial",
      viewport: VIEWPORT,
      screenKind: "screen",
      elements: [
        { name: "検索欄", kind: "入力", testid: "list-search" },
        { name: "外れた欄", kind: "入力", testid: "list-broken" },
      ],
      absent: [],
    });

    assert.deepEqual(error.problems, [
      { name: "外れた欄", count: 0, reason: "error", detail: "detached" },
    ]);
    assert.match(error.message, /sample-list の状態 initial（xl）/);
    assert.match(error.message, /外れた欄: 要素を探す途中で例外が出た（detached）/);
  }),
);

test(
  "captureScreenSnapshot は elements を省くと markdownPath の表から構成要素を読む",
  withTempDir(async (dir) => {
    const markdownPath = join(dir, "sample-list.md");
    writeFileSync(
      markdownPath,
      "---\nkind: screen\n---\n\n## 構成要素\n\n| 構成要素 | 種別 | testid | 備考 |\n| --- | --- | --- | --- |\n| 検索欄 | 入力 | `list-search` | |\n",
    );
    const page = createFakePage({
      'locator:[data-testid="list-search"]': { box: { x: 1, y: 2, width: 3, height: 4 } },
    });

    const result = await captureScreenSnapshot(page, {
      screenId: "sample-list",
      stateId: "empty",
      viewport: VIEWPORT,
      snapshotsDir: dir,
      markdownPath,
      absent: [],
    });

    assert.deepEqual(result.bounds, { 検索欄: [1, 2, 3, 4] });
    assert.deepEqual(result.missing, []);
  }),
);

test(
  "captureScreenSnapshot はダイアログの根に付いた要素 ID を、:scope で根の要素自身と照らす",
  withTempDir(async (dir) => {
    const page = createFakePage({
      [DIALOG]: DIALOG_BOX,
      [`${DIALOG} > locator::scope[data-testid="user-create-dialog"]`]: DIALOG_BOX,
    });

    const result = await captureScreenSnapshot(page, {
      ...DIALOG_OPTIONS,
      elements: [{ name: "ダイアログ本体", kind: "表示", testid: "user-create-dialog" }],
      snapshotsDir: dir,
    });

    assert.deepEqual(result.bounds, { ダイアログ本体: [24, 120, 320, 240] });
  }),
);

test(
  "captureScreenSnapshot は引用符と逆スラッシュを含む要素 ID も、エスケープしたセレクターで根の要素と照らす",
  withTempDir(async (dir) => {
    const page = createFakePage({
      [DIALOG]: DIALOG_BOX,
      [`${DIALOG} > locator::scope[data-testid="a\\"b\\\\c"]`]: DIALOG_BOX,
    });

    const result = await captureScreenSnapshot(page, {
      ...DIALOG_OPTIONS,
      elements: [{ name: "ダイアログ本体", kind: "表示", testid: 'a"b\\c' }],
      snapshotsDir: dir,
    });

    assert.deepEqual(result.bounds, { ダイアログ本体: [24, 120, 320, 240] });
  }),
);

test(
  "captureScreenSnapshot は画面の種別が screen のとき、根の要素自身とは照らさない",
  withTempDir(async (dir) => {
    const page = createFakePage({});

    await assertStopped(page, dir, {
      ...DIALOG_OPTIONS,
      screenKind: "screen",
      elements: [{ name: "ダイアログ本体", kind: "表示", testid: "user-create-dialog" }],
    });

    assert.ok(!page.queries.some((query) => query.includes(":scope")));
  }),
);

const FRAME = { name: "sm", width: 400, height: 300 };

test(
  "captureScreenSnapshot は要素の矩形を撮る画像の範囲に切り詰める",
  withTempDir(async (dir) => {
    const page = createFakePage({
      'locator:[data-testid="left"]': { box: { x: -20, y: 10, width: 100, height: 40 } },
      'locator:[data-testid="bottom"]': { box: { x: 300, y: 280, width: 200, height: 50 } },
    });

    const result = await captureScreenSnapshot(page, {
      screenId: "user-list",
      stateId: "initial",
      viewport: FRAME,
      screenKind: "screen",
      elements: [
        { name: "左にはみ出す要素", kind: "表示", testid: "left" },
        { name: "右下にはみ出す要素", kind: "表示", testid: "bottom" },
      ],
      absent: [],
      snapshotsDir: dir,
    });

    assert.deepEqual(result.bounds, {
      左にはみ出す要素: [0, 10, 80, 40],
      右下にはみ出す要素: [300, 280, 100, 20],
    });
  }),
);

test(
  "captureScreenSnapshot は画像の外の要素と、幅か高さが 1px 以下の要素を見えない要素として扱う",
  withTempDir(async (dir) => {
    const page = createFakePage({
      'locator:[data-testid="outside"]': { box: { x: 410, y: 10, width: 50, height: 40 } },
      'locator:[data-testid="sr-only"]': { box: { x: -1, y: 100, width: 1, height: 1 } },
    });

    const result = await captureScreenSnapshot(page, {
      screenId: "user-list",
      stateId: "initial",
      viewport: FRAME,
      screenKind: "screen",
      elements: [
        { name: "画面の外の要素", kind: "表示", testid: "outside" },
        { name: "読み上げ専用の要素", kind: "表示", testid: "sr-only" },
      ],
      absent: ["画面の外の要素", "読み上げ専用の要素"],
      snapshotsDir: dir,
    });

    assert.deepEqual(result.bounds, {});
    assert.deepEqual(result.missing, ["画面の外の要素", "読み上げ専用の要素"]);
  }),
);

test(
  "captureScreenSnapshot は祖先を含めた不透明度が 0 の要素を見えない要素として扱う",
  withTempDir(async (dir) => {
    const page = createFakePage({
      'locator:[data-testid="hidden"]': {
        box: { x: 10, y: 10, width: 50, height: 40 },
        opacity: 0,
      },
    });

    const result = await captureScreenSnapshot(page, {
      screenId: "user-list",
      stateId: "initial",
      viewport: FRAME,
      screenKind: "screen",
      elements: [{ name: "透明な要素", kind: "表示", testid: "hidden" }],
      absent: ["透明な要素"],
      snapshotsDir: dir,
    });

    assert.deepEqual(result.missing, ["透明な要素"]);
  }),
);

test(
  "captureScreenSnapshot は marked のとき、番号の印を重ねた PNG も撮り、撮った後に印を外す",
  withTempDir(async (dir) => {
    const page = createFakePage({
      'locator:[data-element="カード"]': { box: { x: 0, y: 0, width: 100, height: 50 } },
    });
    const evaluated: unknown[] = [];
    page.evaluate = (_fn, markers) => {
      evaluated.push(markers);
      return Promise.resolve();
    };

    const result = await captureScreenSnapshot(page, {
      screenId: "a",
      stateId: "initial",
      viewport: VIEWPORT,
      snapshotsDir: dir,
      elements: [{ name: "カード", kind: "表示", number: "1" }],
      screenKind: "screen",
      absent: [],
      marked: true,
    });

    assert.equal(result.markedPngPath, join(dir, "a", "initial.xl.marked.png"));
    assert.deepEqual(
      page.screenshots.map((path) => basename(path)),
      ["initial.xl.png", "initial.xl.marked.png"],
    );
    assert.equal(readFileSync(result.pngPath, "utf8"), "png");
    assert.equal(readFileSync(result.markedPngPath, "utf8"), "png");
    for (const shotPath of page.screenshots) {
      assert.equal(existsSync(dirname(shotPath)), false);
    }
    assert.deepEqual(evaluated, [[{ number: "1", rect: [0, 0, 100, 50], child: false }], []]);
  }),
);

function createFakeDocument(): { document: object; ids: Set<string>; removed: string[] } {
  const ids = new Set(["other"]);
  const removed: string[] = [];
  const document = {
    getElementById: (id: string) =>
      ids.has(id)
        ? {
            remove: () => {
              ids.delete(id);
              removed.push(id);
            },
          }
        : null,
    createElement: () => ({
      id: "",
      style: {},
      setAttribute: () => undefined,
      showPopover: () => {
        throw new Error("描画の失敗");
      },
    }),
    body: { append: (element: { id: string }) => ids.add(element.id) },
  };
  return { document, ids, removed };
}

test(
  "captureScreenSnapshot は marked のとき、印の描画が途中で失敗しても印の層を消し、描画の誤りを伝える",
  withTempDir(async (dir) => {
    const page = createFakePage({
      'locator:[data-element="カード"]': { box: { x: 0, y: 0, width: 100, height: 50 } },
    });
    page.evaluate = (fn, markers) => Promise.resolve().then(() => fn(markers));
    const { document, ids, removed } = createFakeDocument();

    Object.defineProperty(globalThis, "document", { value: document, configurable: true });
    try {
      await assert.rejects(
        captureScreenSnapshot(page, {
          screenId: "a",
          stateId: "initial",
          viewport: VIEWPORT,
          snapshotsDir: dir,
          elements: [{ name: "カード", kind: "表示", number: "1" }],
          screenKind: "screen",
          absent: [],
          marked: true,
        }),
        /描画の失敗/,
      );
    } finally {
      Reflect.deleteProperty(globalThis, "document");
    }

    assert.deepEqual(removed, ["screens-snapshot-markers"]);
    assert.deepEqual([...ids], ["other"]);
    assert.deepEqual(
      page.screenshots.map((path) => basename(path)),
      ["initial.xl.png"],
    );
    assert.equal(existsSync(join(dir, "a")), false);
    for (const shotPath of page.screenshots) {
      assert.equal(existsSync(dirname(shotPath)), false);
    }
  }),
);

test(
  "captureScreenSnapshot は marked のとき、印の描画に続けて印の層の削除も失敗したら、描画の誤りを伝える",
  withTempDir(async (dir) => {
    const page = createFakePage({
      'locator:[data-element="カード"]': { box: { x: 0, y: 0, width: 100, height: 50 } },
    });
    page.evaluate = (fn, markers) =>
      Promise.resolve().then(() => {
        fn(markers);
        throw new Error("削除の失敗");
      });
    const { document, removed } = createFakeDocument();

    Object.defineProperty(globalThis, "document", { value: document, configurable: true });
    try {
      await assert.rejects(
        captureScreenSnapshot(page, {
          screenId: "a",
          stateId: "initial",
          viewport: VIEWPORT,
          snapshotsDir: dir,
          elements: [{ name: "カード", kind: "表示", number: "1" }],
          screenKind: "screen",
          absent: [],
          marked: true,
        }),
        /描画の失敗/,
      );
    } finally {
      Reflect.deleteProperty(globalThis, "document");
    }

    assert.deepEqual(removed, ["screens-snapshot-markers"]);
    assert.deepEqual(
      page.screenshots.map((path) => basename(path)),
      ["initial.xl.png"],
    );
    assert.equal(existsSync(join(dir, "a")), false);
    for (const shotPath of page.screenshots) {
      assert.equal(existsSync(dirname(shotPath)), false);
    }
  }),
);

test(
  "captureScreenSnapshot は marked のとき、Page に evaluate が無ければ撮らずに止める",
  withTempDir(async (dir) => {
    const page = createFakePage({
      'locator:[data-element="カード"]': { box: { x: 0, y: 0, width: 100, height: 50 } },
    });
    await assert.rejects(
      captureScreenSnapshot(page, {
        screenId: "a",
        stateId: "initial",
        viewport: VIEWPORT,
        snapshotsDir: dir,
        elements: [{ name: "カード", kind: "表示" }],
        screenKind: "screen",
        absent: [],
        marked: true,
      }),
      /evaluate が要る/,
    );
    assert.deepEqual(page.screenshots, []);
  }),
);

test(
  "captureScreenSnapshot は kind: layout を画面と同じくページ全体で探して撮る",
  withTempDir(async (dir) => {
    const page = createFakePage({
      'locator:[data-element="全体のナビゲーション"]': {
        box: { x: 0, y: 0, width: 100, height: 50 },
      },
    });
    const markdownPath = join(dir, "app-layout.md");
    writeFileSync(
      markdownPath,
      "---\nid: app-layout\nkind: layout\n---\n\n## 構成要素\n\n| 構成要素 | 種別 | 要素 ID（data-testid） |\n| --- | --- | --- |\n| 全体のナビゲーション | 表示 | |\n",
    );

    const result = await captureScreenSnapshot(page, {
      screenId: "app-layout",
      stateId: "guest",
      viewport: VIEWPORT,
      snapshotsDir: dir,
      markdownPath,
      absent: [],
    });

    assert.deepEqual(
      page.screenshots.map((path) => basename(path)),
      ["guest.xl.png"],
    );
    assert.equal(readFileSync(result.pngPath, "utf8"), "png");
    for (const shotPath of page.screenshots) {
      assert.equal(existsSync(dirname(shotPath)), false);
    }
    assert.ok(!page.queries.includes(DIALOG));
  }),
);

test("parseElementsFromScreenMarkdown はコンポーネントの列のある 5 列の表から、要素 ID の列を見出しで引いて読む", () => {
  const markdown = [
    "## 構成要素",
    "",
    "| 番号 | 構成要素 | 種別 | コンポーネント | 要素 ID（data-testid） |",
    "| --- | --- | --- | --- | --- |",
    "| 1 | カード | 表示 | Card | |",
    "| 1-1 | 地域 | 入力 | Select | `card-region` |",
  ].join("\n");

  assert.deepEqual(parseElementsFromScreenMarkdown(markdown), [
    { name: "カード", kind: "表示", number: "1" },
    { name: "地域", kind: "入力", testid: "card-region", number: "1-1", parent: "カード" },
  ]);
});

test("parseElementsFromScreenMarkdown は番号の列のある表から構成番号を読む", () => {
  const markdown = [
    "## 構成要素",
    "",
    "| 番号 | 構成要素 | 種別 | 要素 ID（data-testid） |",
    "| --- | --- | --- | --- |",
    "| 1 | カード | 表示 | |",
    "| 1-1 | 地域 | 入力 | `card-region` |",
  ].join("\n");

  assert.deepEqual(parseElementsFromScreenMarkdown(markdown), [
    { name: "カード", kind: "表示", number: "1" },
    { name: "地域", kind: "入力", testid: "card-region", number: "1-1", parent: "カード" },
  ]);
});

test("buildSnapshotMarkers は座標のある要素だけに番号の印を作り、番号に - を含む要素を子にする", () => {
  assert.deepEqual(
    buildSnapshotMarkers(
      [
        { name: "カード", kind: "表示", number: "1" },
        { name: "地域", kind: "表示", number: "1-1" },
        { name: "出ない文", kind: "表示", number: "2" },
      ],
      { カード: [0, 0, 100, 100], 地域: [10, 10, 20, 20] },
    ),
    [
      { number: "1", rect: [0, 0, 100, 100], child: false },
      { number: "1-1", rect: [10, 10, 20, 20], child: true },
    ],
  );
});

const CARD_ELEMENTS = [
  { name: "表示設定", kind: "表示", number: "1" },
  { name: "表示設定の「確定する」ボタン", kind: "操作", number: "1-1", parent: "表示設定" },
  { name: "連絡先", kind: "表示", number: "2" },
  { name: "連絡先の「確定する」ボタン", kind: "操作", number: "2-1", parent: "連絡先" },
];

test(
  "captureScreenSnapshot は data-element の無い子の要素を、ロールと文言で親の要素の中だけから探し、別の親の同じ文字に当てない",
  withTempDir(async (dir) => {
    const page = createFakePage({
      'locator:[data-element="表示設定"]': { box: { x: 0, y: 0, width: 300, height: 100 } },
      'locator:[data-element="連絡先"]': { box: { x: 0, y: 200, width: 300, height: 100 } },
      'locator:[data-element="連絡先"] > role:button:確定する': {
        box: { x: 10, y: 260, width: 80, height: 30 },
      },
      "role:button:確定する": { box: { x: 10, y: 260, width: 80, height: 30 } },
    });

    const result = await captureScreenSnapshot(page, {
      screenId: "a",
      stateId: "initial",
      viewport: VIEWPORT,
      snapshotsDir: dir,
      elements: CARD_ELEMENTS,
      screenKind: "screen",
      absent: ["表示設定の「確定する」ボタン"],
    });

    assert.deepEqual(result.bounds, {
      表示設定: [0, 0, 300, 100],
      連絡先: [0, 200, 300, 100],
      "連絡先の「確定する」ボタン": [10, 260, 80, 30],
    });
    assert.deepEqual(result.missing, ["表示設定の「確定する」ボタン"]);
    assert.equal(page.queries.includes("role:button:確定する"), false);
  }),
);

test(
  "captureScreenSnapshot は親の要素が見つからない状態では、子の要素をロールと文言で探さずに見つからない扱いにする",
  withTempDir(async (dir) => {
    const page = createFakePage({
      'locator:[data-element="連絡先"]': { box: { x: 0, y: 200, width: 300, height: 100 } },
      'locator:[data-element="連絡先"] > role:button:確定する': {
        box: { x: 10, y: 260, width: 80, height: 30 },
      },
      "role:button:確定する": { box: { x: 10, y: 260, width: 80, height: 30 } },
    });

    const result = await captureScreenSnapshot(page, {
      screenId: "a",
      stateId: "initial",
      viewport: VIEWPORT,
      snapshotsDir: dir,
      elements: CARD_ELEMENTS,
      screenKind: "screen",
      absent: ["表示設定", "表示設定の「確定する」ボタン"],
    });

    assert.deepEqual(result.missing, ["表示設定", "表示設定の「確定する」ボタン"]);
    assert.equal(page.queries.includes("role:button:確定する"), false);
  }),
);

test("findAbsentElements は、DOM にあっても見えていない要素を、出ない要素として返す", async () => {
  const elements = [
    { name: "保存", kind: "操作", testid: "save" },
    { name: "削除", kind: "操作", testid: "delete" },
    { name: "見出し", kind: "表示" },
  ];
  const box = { x: 0, y: 0, width: 10, height: 10 };
  const page = createFakePage({
    'locator:[data-testid="save"]': { box, visible: false },
    'locator:[data-testid="delete"]': { box },
    'locator:[data-element="見出し"]': { box: null },
  });
  assert.deepEqual(await findAbsentElements(page, elements, "screen", VIEWPORT), [
    "保存",
    "見出し",
  ]);
});

test("findAbsentElements は、ダイアログの画面では、ダイアログの外だけにある要素を、出ない要素として返す", async () => {
  const box = { x: 0, y: 0, width: 10, height: 10 };
  const page = createFakePage({
    [DIALOG]: { box },
    'locator:[data-testid="save"]': { box },
    [`${DIALOG} > locator:[data-testid="close"]`]: { box },
  });
  const elements = [
    { name: "保存", kind: "操作", testid: "save" },
    { name: "閉じる", kind: "操作", testid: "close" },
  ];
  assert.deepEqual(await findAbsentElements(page, elements, "dialog", VIEWPORT), ["保存"]);
});

/** `findAbsentElements` の指定の有無。要素 ID で探す要素は、どちらでも同じ判定になる。 */
const MATCH_BY_ROLE_CASES = [
  { label: "", options: undefined },
  { label: "matchByRole: false のときも、", options: { matchByRole: false } },
];

for (const { label, options } of MATCH_BY_ROLE_CASES) {
  test(`findAbsentElements は、${label}ダイアログの根の要素に付いた要素 ID を、出ている要素とする`, async () => {
    const page = createFakePage({
      [DIALOG]: DIALOG_BOX,
      [`${DIALOG} > locator::scope[data-testid="user-create-dialog"]`]: DIALOG_BOX,
    });
    const elements = [{ name: "ダイアログ本体", kind: "表示", testid: "user-create-dialog" }];
    assert.deepEqual(await findAbsentElements(page, elements, "dialog", VIEWPORT, options), []);
  });
}

for (const { label, options } of MATCH_BY_ROLE_CASES) {
  test(`findAbsentElements は、${label}画像の外の要素と、幅か高さが 1px 以下の要素を、出ない要素として返す`, async () => {
    const page = createFakePage({
      'locator:[data-testid="outside"]': { box: { x: 0, y: 400, width: 10, height: 10 } },
      'locator:[data-testid="sr-only"]': { box: { x: 0, y: 0, width: 1, height: 1 } },
      'locator:[data-testid="edge"]': { box: { x: -20, y: 10, width: 100, height: 40 } },
    });
    const elements = [
      { name: "画像の外", kind: "表示", testid: "outside" },
      { name: "読み上げ専用", kind: "表示", testid: "sr-only" },
      { name: "端", kind: "表示", testid: "edge" },
    ];
    assert.deepEqual(await findAbsentElements(page, elements, "screen", FRAME, options), [
      "画像の外",
      "読み上げ専用",
    ]);
  });
}

for (const { label, options } of MATCH_BY_ROLE_CASES) {
  test(`findAbsentElements は、${label}祖先を含めた不透明度が 0 の要素を、出ない要素として返す`, async () => {
    const box = { x: 0, y: 0, width: 10, height: 10 };
    const page = createFakePage({
      'locator:[data-testid="faded"]': { box, opacity: 0 },
      'locator:[data-testid="shown"]': { box, opacity: 0.5 },
    });
    const elements = [
      { name: "消えた文", kind: "表示", testid: "faded" },
      { name: "薄い文", kind: "表示", testid: "shown" },
    ];
    assert.deepEqual(await findAbsentElements(page, elements, "screen", VIEWPORT, options), [
      "消えた文",
    ]);
  });
}

for (const { label, options } of MATCH_BY_ROLE_CASES) {
  test(`findAbsentElements は、${label}自身の不透明度が 1 でも親が 0 の要素を、出ない要素として返す`, async () => {
    const box = { x: 0, y: 0, width: 10, height: 10 };
    const child = (parentOpacity: string): object => ({
      opacity: "1",
      parentElement: { opacity: parentOpacity, parentElement: null },
    });
    const page = createFakePage({
      'locator:[data-testid="faded"]': { box, element: child("0") },
      'locator:[data-testid="shown"]': { box, element: child("0.5") },
    });
    const elements = [
      { name: "消えた親の中の文", kind: "表示", testid: "faded" },
      { name: "薄い親の中の文", kind: "表示", testid: "shown" },
    ];
    const original = Object.getOwnPropertyDescriptor(globalThis, "getComputedStyle");
    Object.defineProperty(globalThis, "getComputedStyle", {
      value: (node: { opacity: string }) => ({ opacity: node.opacity }),
      configurable: true,
    });
    try {
      assert.deepEqual(await findAbsentElements(page, elements, "screen", VIEWPORT, options), [
        "消えた親の中の文",
      ]);
    } finally {
      if (original === undefined) Reflect.deleteProperty(globalThis, "getComputedStyle");
      else Object.defineProperty(globalThis, "getComputedStyle", original);
    }
  });
}

/** 追加された要素を ID で持つ、小さな DOM の代役。印の描画と削除の関数を実際に動かす。 */
function createDrawableDocument(): { document: object; ids: Set<string> } {
  const ids = new Set<string>();
  const createElement = () => {
    const element = {
      id: "",
      style: {},
      textContent: "",
      setAttribute: () => undefined,
      showPopover: () => undefined,
      append: () => undefined,
      getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }),
      remove: () => {
        ids.delete(element.id);
      },
    };
    return element;
  };
  const added = new Map<string, ReturnType<typeof createElement>>();
  const document = {
    getElementById: (id: string) => (ids.has(id) ? added.get(id) : null),
    createElement,
    body: {
      append: (element: ReturnType<typeof createElement>) => {
        ids.add(element.id);
        added.set(element.id, element);
      },
    },
  };
  return { document, ids };
}

for (const failsOnScreenshot of [false, true]) {
  test(
    `captureScreenSnapshot は番号付きの PNG の撮影が${failsOnScreenshot ? "失敗しても" : "終わると"}、印を画面から消す`,
    withTempDir(async (dir) => {
      const page = createFakePage({
        'locator:[data-element="カード"]': { box: { x: 0, y: 0, width: 100, height: 50 } },
      });
      const { document, ids } = createDrawableDocument();
      const layersAtScreenshot: string[][] = [];
      page.evaluate = (fn, markers) => Promise.resolve().then(() => fn(markers));
      page.screenshot = (options) => {
        layersAtScreenshot.push([...ids]);
        writeFileSync(options.path, "png");
        return failsOnScreenshot && options.path.endsWith(".marked.png")
          ? Promise.reject(new Error("撮影の失敗"))
          : Promise.resolve();
      };

      Object.defineProperty(globalThis, "document", { value: document, configurable: true });
      Object.defineProperty(globalThis, "window", {
        value: { innerWidth: 1440, innerHeight: 900 },
        configurable: true,
      });
      try {
        const capture = captureScreenSnapshot(page, {
          screenId: "a",
          stateId: "initial",
          viewport: VIEWPORT,
          snapshotsDir: dir,
          elements: [{ name: "カード", kind: "表示", number: "1" }],
          screenKind: "screen",
          absent: [],
          marked: true,
        });
        if (failsOnScreenshot) await assert.rejects(capture, /撮影の失敗/);
        else await capture;
      } finally {
        Reflect.deleteProperty(globalThis, "document");
        Reflect.deleteProperty(globalThis, "window");
      }

      assert.deepEqual(layersAtScreenshot, [[], ["screens-snapshot-markers"]]);
      assert.deepEqual([...ids], []);
    }),
  );
}

/** 「カード」1 件の画面を撮る options。 */
function cardOptions(screenId: string, snapshotsDir: string): CaptureScreenSnapshotOptions {
  return {
    screenId,
    stateId: "initial",
    viewport: VIEWPORT,
    snapshotsDir,
    elements: [{ name: "カード", kind: "表示", number: "1" }],
    screenKind: "screen",
    absent: [],
  };
}

test(
  "captureScreenSnapshot は marked の撮影か印の削除が失敗したとき、新規撮影では出力先を書かず一時ディレクトリも残さない",
  withTempDir(async (dir) => {
    for (const mode of [
      "marked-screenshot",
      "marked-screenshot-and-remove",
      "remove-markers",
    ] as const) {
      const screenId = `fail-${mode}`;
      const page = createFakePage({
        'locator:[data-element="カード"]': { box: { x: 0, y: 0, width: 100, height: 50 } },
      });
      let shotCount = 0;
      const evaluated: unknown[] = [];
      page.screenshot = (options) => {
        shotCount += 1;
        page.screenshots.push(options.path);
        if (shotCount === 2 && mode !== "remove-markers") {
          return Promise.reject(new Error("番号付きの撮影の失敗"));
        }
        writeFileSync(options.path, "png");
        return Promise.resolve();
      };
      page.evaluate = (_fn, markers) => {
        evaluated.push(markers);
        if (evaluated.length === 2 && mode !== "marked-screenshot") {
          return Promise.reject(new Error("印の削除の失敗"));
        }
        return Promise.resolve();
      };

      const expected = mode === "marked-screenshot" ? /番号付きの撮影の失敗/ : /印の削除の失敗/;
      await assert.rejects(
        captureScreenSnapshot(page, {
          screenId,
          stateId: "initial",
          viewport: VIEWPORT,
          snapshotsDir: dir,
          elements: [{ name: "カード", kind: "表示", number: "1" }],
          screenKind: "screen",
          absent: [],
          marked: true,
        }),
        expected,
      );

      assert.equal(evaluated.length, 2);
      assert.equal(existsSync(join(dir, screenId)), false);
      for (const shotPath of page.screenshots) {
        assert.equal(existsSync(dirname(shotPath)), false);
      }
    }
  }),
);

test(
  "captureScreenSnapshot は前に撮った一式が残る所へ撮り直して失敗したとき、前の PNG、marked PNG、.bounds.json を残し一時ディレクトリを残さない",
  withTempDir(async (dir) => {
    for (const mode of ["draw-markers", "marked-screenshot", "remove-markers"] as const) {
      const screenId = `recapture-${mode}`;
      const outDir = join(dir, screenId);
      mkdirSync(outDir, { recursive: true });
      const pngPath = join(outDir, "initial.xl.png");
      const markedPngPath = join(outDir, "initial.xl.marked.png");
      const boundsPath = join(outDir, "initial.xl.bounds.json");
      writeFileSync(pngPath, "old-png");
      writeFileSync(markedPngPath, "old-marked");
      writeFileSync(boundsPath, '{"old":true}\n');

      const page = createFakePage({
        'locator:[data-element="カード"]': { box: { x: 1, y: 2, width: 100, height: 50 } },
      });
      let shotCount = 0;
      let evalCount = 0;
      page.screenshot = (options) => {
        shotCount += 1;
        page.screenshots.push(options.path);
        if (shotCount === 2 && mode === "marked-screenshot") {
          return Promise.reject(new Error("番号付きの撮影の失敗"));
        }
        writeFileSync(options.path, "new-png");
        return Promise.resolve();
      };
      page.evaluate = () => {
        evalCount += 1;
        if (evalCount === 1 && mode === "draw-markers") {
          return Promise.reject(new Error("描画の失敗"));
        }
        if (evalCount === 2 && mode === "remove-markers") {
          return Promise.reject(new Error("印の削除の失敗"));
        }
        return Promise.resolve();
      };

      await assert.rejects(
        captureScreenSnapshot(page, {
          screenId,
          stateId: "initial",
          viewport: VIEWPORT,
          snapshotsDir: dir,
          elements: [{ name: "カード", kind: "表示", number: "1" }],
          screenKind: "screen",
          absent: [],
          marked: true,
        }),
      );

      assert.equal(readFileSync(pngPath, "utf8"), "old-png");
      assert.equal(readFileSync(markedPngPath, "utf8"), "old-marked");
      assert.equal(readFileSync(boundsPath, "utf8"), '{"old":true}\n');
      assert.deepEqual(readdirSync(outDir).sort(), [
        "initial.xl.bounds.json",
        "initial.xl.marked.png",
        "initial.xl.png",
      ]);
      for (const shotPath of page.screenshots) {
        assert.equal(existsSync(dirname(shotPath)), false);
      }
    }
  }),
);

test(
  "captureScreenSnapshot は 1 枚目の撮影が失敗したとき、出力先を作らず一時ディレクトリを残さない",
  withTempDir(async (dir) => {
    const page = createFakePage({
      'locator:[data-element="カード"]': { box: { x: 0, y: 0, width: 10, height: 10 } },
    });
    page.screenshot = (options) => {
      page.screenshots.push(options.path);
      return Promise.reject(new Error("撮影の失敗"));
    };
    await assert.rejects(captureScreenSnapshot(page, cardOptions("first-shot", dir)), /撮影の失敗/);
    assert.equal(existsSync(join(dir, "first-shot")), false);
    assert.equal(existsSync(dirname(page.screenshots[0] ?? "")), false);
  }),
);

test(
  "captureScreenSnapshot は新しい出力先で置き換えの準備に失敗したとき、作った出力先を消す",
  withTempDir(async (dir) => {
    const page = createFakePage({
      'locator:[data-element="カード"]': { box: { x: 0, y: 0, width: 10, height: 10 } },
    });
    page.screenshot = () => Promise.resolve();
    await assert.rejects(captureScreenSnapshot(page, cardOptions("new-out", dir)), /ENOENT/);
    assert.equal(existsSync(join(dir, "new-out")), false);
  }),
);

test(
  "captureScreenSnapshot は置き換えが途中で失敗したとき、前の版の無いファイルを消して戻す",
  withTempDir(async (dir) => {
    const outDir = join(dir, "no-previous");
    mkdirSync(join(outDir, "initial.xl.bounds.json"), { recursive: true });
    const page = createFakePage({
      'locator:[data-element="カード"]': { box: { x: 0, y: 0, width: 10, height: 10 } },
    });
    await assert.rejects(captureScreenSnapshot(page, cardOptions("no-previous", dir)));
    assert.deepEqual(readdirSync(outDir), ["initial.xl.bounds.json"]);
  }),
);

test(
  "captureScreenSnapshot は置き換えの戻しにも失敗したとき、退避の場所を誤りの文に出し、退避したファイルを残す",
  withTempDir(async (dir) => {
    const outDir = join(dir, "restore-failure");
    mkdirSync(join(outDir, "initial.xl.bounds.json"), { recursive: true });
    const pngPath = join(outDir, "initial.xl.png");
    writeFileSync(pngPath, "old-png");
    const page = createFakePage({
      'locator:[data-element="カード"]': { box: { x: 0, y: 0, width: 10, height: 10 } },
    });

    // constraint: 退避の rename が通った直後の戻しの rename だけを失敗させる操作は、本物のファイルでは挟めないので差し替える(2026-12-26 に置き換えの経路を読んで確認)
    const rename = fs.renameSync;
    const mocked = mock.method(fs, "renameSync", (from: string, to: string) => {
      if (basename(from).startsWith("backup-")) throw new Error("戻しの失敗");
      rename(from, to);
    });
    syncBuiltinESMExports();
    let thrown: unknown;
    try {
      await captureScreenSnapshot(page, cardOptions("restore-failure", dir));
    } catch (error) {
      thrown = error;
    } finally {
      mocked.mock.restore();
      syncBuiltinESMExports();
    }

    const [commitName] = readdirSync(outDir).filter((name) => name.startsWith(".snapshot-"));
    assert.ok(commitName !== undefined);
    const commitDir = join(outDir, commitName);
    assert.equal(readFileSync(join(commitDir, "backup-initial.xl.png"), "utf8"), "old-png");
    assert.ok(thrown instanceof Error);
    assert.ok(thrown.message.includes(commitDir), thrown.message);
    assert.ok(thrown.cause instanceof Error);
  }),
);

test(
  "captureScreenSnapshot は marked を渡さずに撮り直すとき、撮る状態と幅の marked PNG だけを消す",
  withTempDir(async (dir) => {
    const outDir = join(dir, "stale");
    mkdirSync(outDir, { recursive: true });
    for (const file of [
      "initial.xl.marked.png",
      "initial.sm.marked.png",
      "empty.xl.marked.png",
      "initial-2.xl.marked.png",
      "initial.xl2.marked.png",
      "note.txt",
    ]) {
      writeFileSync(join(outDir, file), "old");
    }
    const page = createFakePage({
      'locator:[data-element="カード"]': { box: { x: 0, y: 0, width: 10, height: 10 } },
    });
    page.screenshot = (options) => {
      writeFileSync(options.path, "new-png");
      return Promise.resolve();
    };
    await captureScreenSnapshot(page, cardOptions("stale", dir));
    assert.deepEqual(readdirSync(outDir).sort(), [
      "empty.xl.marked.png",
      "initial-2.xl.marked.png",
      "initial.sm.marked.png",
      "initial.xl.bounds.json",
      "initial.xl.png",
      "initial.xl2.marked.png",
      "note.txt",
    ]);
  }),
);

test(
  "captureScreenSnapshot は marked を渡さない撮り直しの置き換えが失敗したとき、前の marked PNG を戻す",
  withTempDir(async (dir) => {
    const outDir = join(dir, "stale-rollback");
    mkdirSync(join(outDir, "initial.xl.bounds.json"), { recursive: true });
    writeFileSync(join(outDir, "initial.xl.marked.png"), "old-marked");
    const page = createFakePage({
      'locator:[data-element="カード"]': { box: { x: 0, y: 0, width: 10, height: 10 } },
    });
    page.screenshot = (options) => {
      writeFileSync(options.path, "new-png");
      return Promise.resolve();
    };
    await assert.rejects(captureScreenSnapshot(page, cardOptions("stale-rollback", dir)));
    assert.equal(readFileSync(join(outDir, "initial.xl.marked.png"), "utf8"), "old-marked");
    assert.deepEqual(readdirSync(outDir).sort(), [
      "initial.xl.bounds.json",
      "initial.xl.marked.png",
    ]);
  }),
);

test(
  "captureScreenSnapshot は marked を渡さない撮り直しを止めたとき、前の marked PNG を消さない",
  withTempDir(async (dir) => {
    const outDir = join(dir, "stopped");
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, "initial.xl.marked.png"), "old-marked");
    await assert.rejects(
      captureScreenSnapshot(createFakePage({}), cardOptions("stopped", dir)),
      isScreenSnapshotError,
    );
    assert.equal(readFileSync(join(outDir, "initial.xl.marked.png"), "utf8"), "old-marked");
  }),
);

test("findAbsentElements は、matchByRole: false のとき要素 ID と data-element だけで判定する", async () => {
  const box = { x: 0, y: 0, width: 10, height: 10 };
  const page = createFakePage({
    "role:button:保存": { box },
    'locator:[data-element="見出し"]': { box },
  });
  const elements = [
    { name: "「保存」ボタン", kind: "操作" },
    { name: "見出し", kind: "表示" },
  ];
  assert.deepEqual(
    await findAbsentElements(page, elements, "screen", VIEWPORT, { matchByRole: false }),
    ["「保存」ボタン"],
  );
  assert.deepEqual(await findAbsentElements(page, elements, "screen", VIEWPORT), []);
});

test("findAbsentElements は、ダイアログの画面では、ロールと文言もダイアログの中だけで探す", async () => {
  const box = { x: 0, y: 0, width: 10, height: 10 };
  const page = createFakePage({
    [DIALOG]: { box },
    "role:button:保存": { box },
    [`${DIALOG} > role:button:閉じる`]: { box },
  });
  const elements = [
    { name: "「保存」ボタン", kind: "操作" },
    { name: "「閉じる」ボタン", kind: "操作" },
  ];
  assert.deepEqual(await findAbsentElements(page, elements, "dialog", VIEWPORT), [
    "「保存」ボタン",
  ]);
});

test("findAbsentElements は、名前の途中に「表」「テーブル」を含むだけの要素を、ページの table に当てない", async () => {
  const page = createFakePage({ "role:table:": { box: { x: 0, y: 0, width: 10, height: 10 } } });
  const elements = ["表示設定", "代表者名", "テーブル番号", "利用者の表", "利用者テーブル"].map(
    (name) => ({ name, kind: "表示" }),
  );
  assert.deepEqual(await findAbsentElements(page, elements, "screen", VIEWPORT), [
    "表示設定",
    "代表者名",
    "テーブル番号",
  ]);
});

test(
  "captureScreenSnapshot は前の一式の置き換えが途中で失敗したとき、前の一式を戻し一時ディレクトリを残さない",
  withTempDir(async (dir) => {
    const outDir = join(dir, "mid-replace");
    mkdirSync(outDir, { recursive: true });
    const previous = {
      "initial.xl.bounds.json": '{"old":true}\n',
      "initial.xl.marked.png": "old-marked",
      "initial.xl.png": "old-png",
    };
    for (const [file, content] of Object.entries(previous)) {
      writeFileSync(join(outDir, file), content);
    }
    const page = createFakePage({
      'locator:[data-element="カード"]': { box: { x: 0, y: 0, width: 10, height: 10 } },
    });

    // constraint: 1 枚目と番号付きの画像を置き換えた後に座標の置き換えだけを失敗させる操作は、本物のファイルでは挟めないので差し替える(2026-12-26 に置き換えの経路を読んで確認)
    const rename = fs.renameSync;
    const mocked = mock.method(fs, "renameSync", (from: string, to: string) => {
      if (basename(from) === "next-initial.xl.bounds.json") throw new Error("置き換えの失敗");
      rename(from, to);
    });
    page.evaluate = () => Promise.resolve();
    syncBuiltinESMExports();
    try {
      await assert.rejects(
        captureScreenSnapshot(page, { ...cardOptions("mid-replace", dir), marked: true }),
        /置き換えの失敗/,
      );
    } finally {
      mocked.mock.restore();
      syncBuiltinESMExports();
    }

    assert.deepEqual(readdirSync(outDir).sort(), Object.keys(previous));
    for (const [file, content] of Object.entries(previous)) {
      assert.equal(readFileSync(join(outDir, file), "utf8"), content);
    }
    assert.equal(page.screenshots.length, 2);
    for (const shotPath of page.screenshots) {
      assert.equal(existsSync(dirname(shotPath)), false);
    }
  }),
);

test(
  "findAbsentElements は、ロールと文言で見える要素を absent に含めず、隠れている要素を absent に含め、captureScreenSnapshot と一致する",
  withTempDir(async (dir) => {
    const box = { x: 10, y: 20, width: 100, height: 30 };
    const page = createFakePage({
      "role:button:保存": { box },
      "role:button:削除": { box, visible: false },
      'locator:[data-element="連絡先"]': { box: { x: 0, y: 200, width: 300, height: 100 } },
      'locator:[data-element="連絡先"] > role:button:確定する': { box },
      "role:button:確定する": { box },
    });
    const elements = [
      { name: "「保存」ボタン", kind: "操作", number: "1" },
      { name: "「削除」ボタン", kind: "操作", number: "2" },
      { name: "表示設定", kind: "表示", number: "3" },
      { name: "表示設定の「確定する」ボタン", kind: "操作", number: "3-1", parent: "表示設定" },
      { name: "連絡先", kind: "表示", number: "4" },
      { name: "連絡先の「確定する」ボタン", kind: "操作", number: "4-1", parent: "連絡先" },
    ];

    const absent = await findAbsentElements(page, elements, "screen", VIEWPORT);
    assert.deepEqual(absent, ["「削除」ボタン", "表示設定", "表示設定の「確定する」ボタン"]);

    const captured = await captureScreenSnapshot(page, {
      screenId: "role-screen",
      stateId: "initial",
      viewport: VIEWPORT,
      snapshotsDir: dir,
      elements,
      screenKind: "screen",
      absent,
    });
    assert.deepEqual(captured.missing, absent);
    assert.deepEqual(Object.keys(captured.bounds), [
      "「保存」ボタン",
      "連絡先",
      "連絡先の「確定する」ボタン",
    ]);
  }),
);

test(
  "findAbsentElements は、ロールと文言で複数見つかった要素と例外の要素を absent に含めず、captureScreenSnapshot の誤りに任せる",
  withTempDir(async (dir) => {
    const box = { x: 10, y: 20, width: 100, height: 30 };
    const elements = [
      { name: "「保存」ボタン", kind: "操作" },
      { name: "「削除」ボタン", kind: "操作" },
    ];

    const ambiguousPage = createFakePage({
      "role:button:保存": [box, { x: 10, y: 60, width: 100, height: 30 }].map((b) => ({ box: b })),
      "role:button:削除": { box, visible: false },
    });
    const ambiguousAbsent = await findAbsentElements(ambiguousPage, elements, "screen", VIEWPORT);
    assert.deepEqual(ambiguousAbsent, ["「削除」ボタン"]);
    const ambiguousError = await assertStopped(ambiguousPage, dir, {
      screenId: "role-ambiguous",
      stateId: "initial",
      viewport: VIEWPORT,
      elements,
      screenKind: "screen",
      absent: ambiguousAbsent,
    });
    assert.deepEqual(ambiguousError.problems, [
      { name: "「保存」ボタン", count: 2, reason: "ambiguous" },
    ]);

    const errorPage = createFakePage({
      "role:button:保存": { box: null, throws: true },
      "role:button:削除": { box, visible: false },
    });
    const errorAbsent = await findAbsentElements(errorPage, elements, "screen", VIEWPORT);
    assert.deepEqual(errorAbsent, ["「削除」ボタン"]);
    const thrownError = await assertStopped(errorPage, dir, {
      screenId: "role-error",
      stateId: "initial",
      viewport: VIEWPORT,
      elements,
      screenKind: "screen",
      absent: errorAbsent,
    });
    assert.deepEqual(thrownError.problems, [
      { name: "「保存」ボタン", count: 0, reason: "error", detail: "detached" },
    ]);
  }),
);

test(
  "captureScreenSnapshot は複数ファイルの置き換えが途中で失敗したとき、先に置き換えたファイルを戻し一時ディレクトリを残さない",
  withTempDir(async (dir) => {
    const outDir = join(dir, "rollback");
    mkdirSync(join(outDir, "initial.xl.bounds.json"), { recursive: true });
    const pngPath = join(outDir, "initial.xl.png");
    const markedPngPath = join(outDir, "initial.xl.marked.png");
    writeFileSync(pngPath, "old-png");
    writeFileSync(markedPngPath, "old-marked");

    const page = createFakePage({
      'locator:[data-element="カード"]': { box: { x: 1, y: 2, width: 100, height: 50 } },
    });
    page.evaluate = () => Promise.resolve();
    page.screenshot = (options) => {
      page.screenshots.push(options.path);
      writeFileSync(options.path, "new-png");
      return Promise.resolve();
    };

    await assert.rejects(
      captureScreenSnapshot(page, {
        screenId: "rollback",
        stateId: "initial",
        viewport: VIEWPORT,
        snapshotsDir: dir,
        elements: [{ name: "カード", kind: "表示", number: "1" }],
        screenKind: "screen",
        absent: [],
        marked: true,
      }),
    );

    assert.equal(readFileSync(pngPath, "utf8"), "old-png");
    assert.equal(readFileSync(markedPngPath, "utf8"), "old-marked");
    assert.deepEqual(readdirSync(outDir).sort(), [
      "initial.xl.bounds.json",
      "initial.xl.marked.png",
      "initial.xl.png",
    ]);
    for (const shotPath of page.screenshots) {
      assert.equal(existsSync(dirname(shotPath)), false);
    }
  }),
);

test(
  "captureScreenSnapshot は 1 件の置き換えと、その戻しの両方が失敗したとき、退避の場所を誤りの文に出し、退避したファイルを残す",
  withTempDir(async (dir) => {
    const outDir = join(dir, "replace-and-restore-failure");
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, "initial.xl.png"), "old-png");
    const page = createFakePage({
      'locator:[data-element="カード"]': { box: { x: 0, y: 0, width: 10, height: 10 } },
    });
    page.screenshot = (options) => {
      writeFileSync(options.path, "new-png");
      return Promise.resolve();
    };

    // constraint: 退避の rename が通った後の置き換えと戻しの rename だけを失敗させる操作は、本物のファイルでは挟めないので差し替える(2026-12-26 に置き換えの経路を読んで確認)
    const rename = fs.renameSync;
    const mocked = mock.method(fs, "renameSync", (from: string, to: string) => {
      if (/^(next|backup)-/.test(basename(from)))
        throw new Error(`rename の失敗: ${basename(from)}`);
      rename(from, to);
    });
    syncBuiltinESMExports();
    let thrown: unknown;
    try {
      await captureScreenSnapshot(page, cardOptions("replace-and-restore-failure", dir));
    } catch (error) {
      thrown = error;
    } finally {
      mocked.mock.restore();
      syncBuiltinESMExports();
    }

    const [commitName] = readdirSync(outDir).filter((name) => name.startsWith(".snapshot-"));
    assert.ok(commitName !== undefined);
    const commitDir = join(outDir, commitName);
    assert.equal(readFileSync(join(commitDir, "backup-initial.xl.png"), "utf8"), "old-png");
    assert.ok(thrown instanceof Error);
    assert.ok(thrown.message.includes(commitDir), thrown.message);
    assert.ok(thrown.cause instanceof Error);
    assert.equal(thrown.cause.message, "rename の失敗: next-initial.xl.png");
  }),
);

test("findAbsentElements は、matchByRole: false のとき、探す途中の例外をそのまま投げる", async () => {
  const page = createFakePage({
    'locator:[data-testid="save"]': { box: null, throws: true },
  });
  const elements = [{ name: "保存", kind: "操作", testid: "save" }];
  await assert.rejects(
    findAbsentElements(page, elements, "screen", VIEWPORT, { matchByRole: false }),
    /detached/,
  );
});
