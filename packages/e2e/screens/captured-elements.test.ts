import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import {
  buildCapturedScreen,
  compareWithTable,
  readCapturedScreen,
  readVisibleElements,
  stateKeys,
  writeCapturedState,
  type CapturedScreenInput,
  type MarkedScope,
  type TableRow,
} from "./captured-elements.ts";
import type { SnapshotLocator } from "./element-locators.ts";
import type { MarkedElement, UnbuiltElement } from "./element-map.ts";

const mark = (name: string, rest: Partial<MarkedElement> = {}): MarkedElement => ({
  name,
  ancestors: [],
  ...rest,
});

const button = (name: string, testid: string, rest: Partial<MarkedElement> = {}) =>
  mark(name, { kind: "操作", testid, ...rest });

const unrendered: UnbuiltElement = {
  screenId: "s",
  name: "未実装のボタン",
  kind: "操作",
  testid: "s-later",
  reason: "unimplemented",
  note: "未実装",
  after: "保存",
};

const rows: readonly TableRow[] = [
  { name: "見出し", kind: "表示" },
  { name: "保存", kind: "操作", testid: "s-save" },
  { name: "未実装のボタン", kind: "操作", testid: "s-later" },
];

const marks = [mark("見出し"), button("保存", "s-save")];

const input = (
  elements: readonly MarkedElement[],
  rest: Partial<CapturedScreenInput> = {},
): CapturedScreenInput => ({
  screenId: "s",
  keys: ["ready.desktop"],
  states: { "ready.desktop": elements },
  unbuilt: [unrendered],
  skipped: [],
  ...rest,
});

/** 撮影の後の比較のコマンドと同じ順に、組み立てて表と照らす。 */
const check = (value: CapturedScreenInput, table: readonly TableRow[] = rows) => {
  const { elements, errors } = buildCapturedScreen(value);
  return [...errors, ...compareWithTable(value.screenId, elements, table)];
};

const assertError = (errors: readonly string[], pattern: RegExp) =>
  assert.ok(
    errors.some((error) => pattern.test(error)),
    `${String(pattern)} が無い: ${errors.join(" / ")}`,
  );

describe("撮影の目印と表の比較", () => {
  it("目印と一覧が表と一致すれば、誤りが無い", () => {
    assert.deepEqual(check(input(marks)), []);
  });

  it("目印を 1 つ消すと失敗する", () => {
    assertError(check(input([mark("見出し")])), /表の「保存」が、撮影の目印にも一覧にも無い/);
  });

  it("目印の名前を変えると失敗する", () => {
    const errors = check(input([mark("題"), button("保存", "s-save")]));
    assertError(errors, /表の「見出し」が/);
    assertError(errors, /「題」が表に無い/);
  });

  it("撮れないはずの要素が画面に出ると失敗する", () => {
    const errors = check(input([...marks, button("未実装のボタン", "s-later")]));
    assertError(errors, /一覧の「未実装のボタン」が画面に出ている/);
  });

  it("目印の無い要素でも、一覧の要素 ID が画面に出ると失敗する", () => {
    const errors = check(input([...marks, { testid: "s-later", ancestors: [] }]));
    assertError(errors, /一覧の「未実装のボタン」が画面に出ている/);
  });

  it("種別と要素 ID が表と違うと失敗する", () => {
    const errors = check(input([mark("見出し"), mark("保存", { testid: "s-other" })]));
    assertError(errors, /種別が表と違う/);
    assertError(errors, /要素 ID が表と違う/);
  });

  it("JSON が無いと失敗する", () => {
    assertError(check(input(marks, { states: undefined })), /撮影の JSON が無い/);
  });

  it("状態のキーが足りないか余ると失敗する", () => {
    const errors = check(input(marks, { keys: ["ready.mobile"] }));
    assertError(errors, /ready\.mobile が無い/);
    assertError(errors, /撮らないはずの ready\.desktop/);
  });

  it("目印が 1 つも読めない状態があると失敗する", () => {
    assertError(check(input([])), /目印が 1 つも読めない/);
  });

  it("表に行が無いと失敗する", () => {
    assertError(check(input(marks), []), /表に行が無い/);
  });

  it("状態によって親が違うと、画面と要素の名前を出して失敗する", () => {
    const value = input([], {
      keys: ["a.desktop", "b.desktop"],
      states: {
        "a.desktop": [mark("見出し"), button("保存", "s-save", { ancestors: ["見出し"] })],
        "b.desktop": marks,
      },
    });
    assertError(check(value), /^s: 「保存」の 親 が状態によって違う/);
  });

  it("親にしない要素は飛ばして、状態の違いにしない", () => {
    const value = input([], {
      keys: ["a.desktop", "b.desktop"],
      skipped: ["ツールバー"],
      states: {
        "a.desktop": [mark("見出し"), button("保存", "s-save", { ancestors: ["ツールバー"] })],
        "b.desktop": marks,
      },
    });
    assert.deepEqual(buildCapturedScreen(value).errors, []);
  });

  it("繰り返す要素は data-repeat の形を要素 ID にする", () => {
    const item = button("項目", "s-item-1", { repeat: "s-item-{id}" });
    const second = button("項目", "s-item-2", { repeat: "s-item-{id}" });
    const { elements, errors } = buildCapturedScreen(input([item, second], { unbuilt: [] }));
    assert.deepEqual(errors, []);
    assert.deepEqual(elements, [{ name: "項目", kind: "操作", testid: "s-item-{id}" }]);
  });

  it("data-repeat の無い同じ名前が 2 つあると失敗する", () => {
    assertError(check(input([...marks, mark("見出し")])), /「見出し」が 2 件ある/);
  });

  it("root を渡すと、root とその配下だけを読む", () => {
    const value = input(
      [mark("外"), mark("本体", { ancestors: ["外"] }), mark("文", { ancestors: ["外", "本体"] })],
      { root: "本体", unbuilt: [] },
    );
    assert.deepEqual(buildCapturedScreen(value).elements, [
      { name: "本体", kind: "表示" },
      { name: "文", kind: "表示", parent: "本体" },
    ]);
  });

  it("撮らない画面は、一覧だけで組み立てる", () => {
    const { after: _after, ...first } = unrendered;
    const value = input([], {
      keys: [],
      states: undefined,
      unbuilt: [first],
    });
    assert.deepEqual(check(value, rows.slice(2)), []);
  });
});

describe("目印の読み取りと書き出し", () => {
  it("見えている要素だけを返す", async () => {
    const elements = [mark("見える"), mark("隠れた")];
    const locatorOf = (visible: boolean): SnapshotLocator => {
      const self: SnapshotLocator = {
        count: async () => 1,
        nth: () => self,
        isVisible: async () => visible,
        boundingBox: async () => ({ x: 0, y: 0, width: 10, height: 10 }),
        locator: () => self,
        getByRole: () => self,
        getByLabel: () => self,
        getByPlaceholder: () => self,
        getByText: () => self,
      };
      return self;
    };
    const scope: MarkedScope = {
      locator: () => ({
        ...locatorOf(true),
        nth: (index: number) => locatorOf(index === 0),
        // constraint: 偽の範囲は、渡された関数を実行せず、読んだ結果を返す
        evaluateAll: async () => elements,
      }),
    };
    const read = await readVisibleElements(scope, { name: "desktop", width: 100, height: 100 });
    assert.deepEqual(read, [mark("見える")]);
  });

  it("状態ごとに置き換え、elements を省くとキーを消す", () => {
    const dir = mkdtempSync(join(tmpdir(), "captured-elements-"));
    try {
      writeCapturedState(dir, "s", "b.desktop", marks);
      writeCapturedState(dir, "s", "a.desktop", []);
      writeCapturedState(dir, "s", "b.desktop");
      assert.deepEqual(readCapturedScreen(dir, "s"), { "a.desktop": [] });
      assert.equal(readCapturedScreen(dir, "other"), undefined);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("状態と幅のキーを並べる", () => {
    const screen = { states: [{ stateId: "ready", viewports: ["desktop", "mobile"] }] };
    assert.deepEqual(stateKeys(screen), ["ready.desktop", "ready.mobile"]);
  });
});
