/**
 * 画面仕様の構成要素を、Playwright の Page か Locator の中で探す探し方の雛形。
 *
 * `capture-screen-snapshots.mts` が import する。`node:fs` などの Node.js の組み込みを import しないので、
 * ブラウザーで動くコード（Storybook のパネルなど）からも同じ探し方を使える。
 * 利用者のリポジトリへ `capture-screen-snapshots.mts` と一緒に写して使う。
 */

/** 画面の Markdown の `## 構成要素` の表から読んだ、1 つの要素の探し方。 */
export type ScreenElementSelectorSpec = {
  name: string;
  kind: string;
  testid?: string;
  /** 構成番号（`3`、`3-1`）。番号付きの PNG の印に書く。省くと表の行の順の番号にする */
  number?: string;
  /** 親の構成要素の名前。構成番号の最後の `-` の前の番号を持つ要素。ロールと文言で探すとき、親の要素の中だけを探す */
  parent?: string;
};

/** 要素の矩形。Playwright の `Locator.boundingBox()` の戻り値と同じ形。 */
export type SnapshotBoundingBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/** ロールで探すときに使うロール。 */
export type SnapshotRole =
  | "button"
  | "link"
  | "searchbox"
  | "textbox"
  | "combobox"
  | "table"
  | "heading";

/** 要素を探す起点。Playwright の `Page` と `Locator` の両方が持つメソッド。 */
export type SnapshotScope = {
  locator(selector: string): SnapshotLocator;
  getByRole(role: SnapshotRole, options?: { name: string; exact: boolean }): SnapshotLocator;
  getByLabel(text: string, options: { exact: boolean }): SnapshotLocator;
  getByPlaceholder(text: string, options: { exact: boolean }): SnapshotLocator;
  getByText(text: string, options: { exact: boolean }): SnapshotLocator;
};

/** ヘルパーが使う Playwright の `Locator` のメソッド。 */
export type SnapshotLocator = {
  count(): Promise<number>;
  nth(index: number): SnapshotLocator;
  isVisible(): Promise<boolean>;
  boundingBox(): Promise<SnapshotBoundingBox | null>;
  /** 要素の上でブラウザーの関数を実行する。Playwright の Locator が持つ。無ければ、不透明度を確かめない。 */
  evaluate?(pageFunction: (element: Element) => number): Promise<number>;
} & SnapshotScope;

/** 表示されているダイアログを探すセレクター。`kind` が `dialog` の画面では、この中だけで構成要素を探す。 */
export const DIALOG_SELECTOR = '[role="dialog"], [role="alertdialog"], dialog[open]';

const TESTID_DYNAMIC_PART = /\{[^}]+\}/;

/**
 * 要素の探し方から、試す順に Locator を並べる。testid がある要素は testid の Locator だけを返す。
 * testid が無い要素は、モックの `data-element` の Locator を先頭に置き、ロールと文言の Locator を続ける。
 * ロールと文言の名前は完全一致で探す。名前を付けない見出しの Locator は使わない。
 *
 * @param scope - 探す起点。見えているダイアログがあればその Locator、無ければ Page。testid と `data-element` もこの中で探す
 * @param element - 構成要素の探し方
 * @returns 試す順の Locator
 * @example
 * buildCandidateLocators(page, { name: "検索欄", kind: "入力", testid: "list-search" });
 * // => [page.locator('[data-testid="list-search"]')]
 */
export function buildCandidateLocators(
  scope: SnapshotScope,
  element: ScreenElementSelectorSpec,
): SnapshotLocator[] {
  if (element.testid !== undefined && element.testid.length > 0) {
    return [scope.locator(toTestIdSelector(element.testid))];
  }
  return [scope.locator(toDataElementSelector(element.name)), ...buildRoleLocators(scope, element)];
}

/**
 * 要素の名前と種別から推したロールと文言の Locator を、試す順に並べる。名前は完全一致で探す。
 * 名前が「表」か「テーブル」で終わる要素だけは、名前を指定せずに table を探す。
 *
 * @param scope - 探す起点
 * @param element - 構成要素の探し方。`testid` は見ない
 * @returns 試す順の Locator
 * @example
 * buildRoleLocators(page, { name: "「保存」ボタン", kind: "操作" });
 * // => [page.getByRole("button", { name: "保存", exact: true }), page.getByRole("link", { name: "保存", exact: true })]
 */
export function buildRoleLocators(
  scope: SnapshotScope,
  element: ScreenElementSelectorSpec,
): SnapshotLocator[] {
  const quotedMatch = /「([^」]+)」/.exec(element.name);
  const label = quotedMatch?.[1] ?? element.name;
  const exact = { exact: true };
  const named = { name: label, exact: true };

  if (element.kind === "操作" || element.name.endsWith("ボタン")) {
    return [scope.getByRole("button", named), scope.getByRole("link", named)];
  }
  if (element.name.includes("検索")) {
    return [
      scope.getByRole("searchbox", named),
      scope.getByRole("textbox", named),
      scope.getByPlaceholder(label, exact),
    ];
  }
  if (element.kind === "入力" || element.name.endsWith("欄")) {
    return [
      scope.getByLabel(label, exact),
      scope.getByRole("textbox", named),
      scope.getByRole("combobox", named),
    ];
  }
  // constraint: table は名前を付けずに探すので、名前の途中の「表」（「表示設定」「代表者名」）で無関係の table に当てないよう、末尾だけで見分ける
  if (element.name.endsWith("テーブル") || element.name.endsWith("表")) {
    return [scope.getByRole("table")];
  }
  if (element.name.includes("タイトル") || element.name.includes("見出し")) {
    return [scope.getByRole("heading", named)];
  }
  return [scope.getByText(label, exact)];
}

/**
 * testid が `{id}` のような動的な部分を持つかを見分ける。動的な部分を持つ testid は、表の 1 行で同じ種類の要素の並びを表す。
 *
 * @param testid - 構成要素の表の testid
 * @returns 動的な部分を持てば true
 * @example
 * isDynamicTestId("user-row-{id}");
 * // => true
 */
export function isDynamicTestId(testid: string): boolean {
  return TESTID_DYNAMIC_PART.test(testid);
}

/**
 * 構成要素の名前から、モックの `data-element` の属性セレクターを作る。
 *
 * @param name - 構成要素の名前
 * @returns `[data-element="..."]` のセレクター
 * @example
 * toDataElementSelector("画面見出し");
 * // => '[data-element="画面見出し"]'
 */
export function toDataElementSelector(name: string): string {
  return `[data-element="${escapeAttributeValue(name)}"]`;
}

/**
 * testid から CSS の属性セレクターを作る。`{id}` のような動的な部分は、前後の固定の部分の一致に置き換える。
 *
 * @param testid - 構成要素の表の testid
 * @returns `[data-testid...]` のセレクター
 * @example
 * toTestIdSelector("user-row-{id}");
 * // => '[data-testid^="user-row-"]'
 */
export function toTestIdSelector(testid: string): string {
  if (!TESTID_DYNAMIC_PART.test(testid)) {
    return `[data-testid="${escapeAttributeValue(testid)}"]`;
  }
  const parts = testid.split(new RegExp(TESTID_DYNAMIC_PART.source, "g"));
  const first = parts[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1] ?? "") : "";
  const middle = parts.slice(1, -1).filter((part) => part.length > 0);
  const conditions = [
    ...(first.length > 0 ? [`[data-testid^="${escapeAttributeValue(first)}"]`] : []),
    ...middle.map((part) => `[data-testid*="${escapeAttributeValue(part)}"]`),
    ...(last.length > 0 ? [`[data-testid$="${escapeAttributeValue(last)}"]`] : []),
  ];
  return conditions.length > 0 ? conditions.join("") : "[data-testid]";
}

/**
 * CSS の属性セレクターの二重引用符の中に置けるよう、`\` と `"` をエスケープする。
 *
 * @param value - 属性の値
 * @returns エスケープした値
 * @example
 * escapeAttributeValue('a"b');
 * // => 'a\\"b'
 */
function escapeAttributeValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}
