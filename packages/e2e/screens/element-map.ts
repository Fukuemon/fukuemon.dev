/** 画面仕様書の構成要素の対応表を組み立てる関数。HTML、ファイル、Playwright に依存しない。 */

/**
 * 画面仕様書の構成要素の種別。利用者がその要素で何をするかで使い分ける。
 * 値や状態を見るだけの要素（API の値を出す要素を含む）と `data-kind` を省いた要素は `表示`、値を入力する要素は `入力`、押して動かす要素は `操作` にする。
 */
export type ElementKind = "表示" | "入力" | "操作";

/** 対応表の 1 つの構成要素。 */
export type ScreenElement = Readonly<{
  name: string;
  kind: ElementKind;
  testid?: string;
  parent?: string;
}>;

/** 入れ子をそろえる前の構成要素。 */
export type NestedElement = Readonly<
  Omit<ScreenElement, "parent"> & {
    /** 構成要素である祖先の名前。外側から内側の順に並べる。 */
    ancestors: readonly string[];
  }
>;

/** ビルドした HTML に目印が出ないので、手で書く構成要素。 */
export type UnbuiltElement = Readonly<{
  screenId: string;
  name: string;
  kind: ElementKind;
  testid?: string;
  /** ビルドした HTML に出ない理由の種類。 */
  reason: "unimplemented" | "not-captured";
  /** 理由の説明。 */
  note: string;
  parent?: string;
  /** 表で直前に置く構成要素の名前。省くと先頭に置く。 */
  after?: string;
}>;

/** 同じ名前の構成要素で、場所によって違う項目。 */
export type Inconsistency = Readonly<{
  name: string;
  field: "種別" | "要素 ID" | "親";
  /** 現れた順の値。値の無い場所は「なし」。 */
  values: readonly string[];
}>;

const NO_VALUE = "なし";

/**
 * 複数のページか状態の並びを 1 つにまとめる。
 * 前の並びの順を残し、後の並びにだけある要素を、その並びで直前にある要素のすぐ後ろに置く。
 *
 * @param lists - ページか状態ごとの構成要素の並び。同じ名前は最初のものを残す
 * @returns 名前が重ならない 1 つの並び
 * @example
 * mergeElementLists([[a, c], [a, b]]); // => [a, b, c]
 */
export function mergeElementLists(
  lists: readonly (readonly ScreenElement[])[],
): readonly ScreenElement[] {
  const merged: ScreenElement[] = [];
  for (const list of lists) {
    let previous: string | undefined;
    for (const element of list) {
      if (!merged.some((known) => known.name === element.name)) {
        const at = merged.findIndex((known) => known.name === previous);
        merged.splice(at + 1, 0, element);
      }
      previous = element.name;
    }
  }
  return merged;
}

/**
 * 構成要素の入れ子を 2 段にそろえ、それぞれに親を決める。
 *
 * @param elements - 祖先の名前を持つ構成要素
 * @param topLevel - 親を持たせない要素の名前
 * @param skipped - 親にしない要素の名前。飛ばして、その外側の祖先を親にする
 * @returns 親を `parent` に持つ構成要素。並びは変えない
 * @example
 * flattenNesting([{ name: "ボタン", kind: "操作", ancestors: ["節", "帯"] }], [], []);
 * // => [{ name: "ボタン", kind: "操作", parent: "節" }]
 */
export function flattenNesting(
  elements: readonly NestedElement[],
  topLevel: readonly string[],
  skipped: readonly string[],
): readonly ScreenElement[] {
  return elements.map(({ ancestors, ...element }) => {
    const chain = ancestors.filter((name) => !skipped.includes(name));
    const parent = chain.filter((name) => topLevel.includes(name)).at(-1) ?? chain[0];
    return parent === undefined || topLevel.includes(element.name)
      ? element
      : { ...element, parent };
  });
}

/**
 * 手で書く構成要素を、上から順に `after` の要素のすぐ後ろに差し込む。
 *
 * @param elements - 差し込む先の並び
 * @param unbuilt - 差し込む構成要素
 * @returns 差し込んだ並びと、並びに無かった `after` の名前。無かった要素は差し込まない
 * @example
 * insertUnbuiltElements([a], [{ ...b, after: "a" }]).elements; // => [a, b]
 */
export function insertUnbuiltElements(
  elements: readonly ScreenElement[],
  unbuilt: readonly UnbuiltElement[],
): Readonly<{ elements: readonly ScreenElement[]; missingAfter: readonly string[] }> {
  const result = [...elements];
  const missingAfter: string[] = [];
  for (const { name, kind, testid, parent, after } of unbuilt) {
    const at = after === undefined ? -1 : result.findIndex((element) => element.name === after);
    if (after !== undefined && at === -1) {
      missingAfter.push(after);
      continue;
    }
    result.splice(at + 1, 0, {
      name,
      kind,
      ...(testid === undefined ? {} : { testid }),
      ...(parent === undefined ? {} : { parent }),
    });
  }
  return { elements: result, missingAfter };
}

/**
 * 同じ名前の構成要素の種別、要素 ID、親が場所によって違うものを集める。
 *
 * @param occurrences - 全ての場所の構成要素。同じ名前を何度含んでもよい
 * @returns 名前と項目ごとの違い。違いが無ければ空
 * @example
 * findInconsistencies([{ name: "a", kind: "表示" }, { name: "a", kind: "操作" }]);
 * // => [{ name: "a", field: "種別", values: ["表示", "操作"] }]
 */
export function findInconsistencies(
  occurrences: readonly ScreenElement[],
): readonly Inconsistency[] {
  const names = [...new Set(occurrences.map((element) => element.name))];
  return names.flatMap((name) => {
    const group = occurrences.filter((element) => element.name === name);
    return [
      ...differing(
        name,
        "種別",
        group.map((element) => element.kind),
      ),
      ...differing(
        name,
        "要素 ID",
        group.map((element) => element.testid ?? NO_VALUE),
      ),
      ...differing(
        name,
        "親",
        group.map((element) => element.parent ?? NO_VALUE),
      ),
    ];
  });
}

/** 値が 2 通り以上あれば、その違いを返す。 */
function differing(
  name: string,
  field: Inconsistency["field"],
  values: readonly string[],
): Inconsistency[] {
  const distinct = [...new Set(values)];
  return distinct.length > 1 ? [{ name, field, values: distinct }] : [];
}

/** 画面の目印か `data-testid` を持つ 1 つの要素。 */
export type MarkedElement = Readonly<{
  /** `data-element`。`data-testid` だけを持つ要素は持たない。 */
  name?: string;
  kind?: string;
  repeat?: string;
  testid?: string;
  /** 目印を持つ祖先の名前。外側から内側の順。 */
  ancestors: readonly string[];
}>;

const isKind = (value: string): value is ElementKind =>
  value === "表示" || value === "入力" || value === "操作";

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * 要素 ID が、`{id}` のような動く部分を持つ形に合うかを返す。
 *
 * @param testid - 画面の要素 ID
 * @param shape - 表か `data-repeat` の要素 ID の形
 * @returns 合えば true
 * @example
 * matchesShape("row-1", "row-{id}"); // => true
 */
export function matchesShape(testid: string, shape: string): boolean {
  const pattern = shape
    .split(/\{[^}]*\}/)
    .map(escapeRegExp)
    .join(".+");
  return new RegExp(`^${pattern}$`).test(testid);
}

/**
 * 目印の範囲を決める。`root` があれば、`root` とその配下だけを残し、祖先を `root` から始める。
 *
 * @param element - 目印を持つ要素
 * @param root - 範囲の起点の構成要素の名前。省くと `excluded` とその配下を除く
 * @param excluded - 別の画面の起点の名前
 * @returns 範囲の中なら要素、外なら空
 * @example
 * scopeElement({ name: "b", ancestors: ["x", "a"] }, "a", []); // => [{ name: "b", ancestors: ["a"] }]
 */
export function scopeElement(
  element: MarkedElement,
  root: string | undefined,
  excluded: readonly string[],
): MarkedElement[] {
  if (element.name === undefined) return [];
  const path = [...element.ancestors, element.name];
  if (root === undefined) return path.some((step) => excluded.includes(step)) ? [] : [element];
  const start = path.indexOf(root);
  return start === -1 ? [] : [{ ...element, ancestors: element.ancestors.slice(start) }];
}

/** 要素 ID を決める `data-testid` が無いと、表に実在しない ID か空欄が出るものの誤り。 */
const missingTestidErrors = (name: string, kind: string, repeat: string | undefined): string[] => {
  if (repeat !== undefined) return [`「${name}」に data-repeat があるのに data-testid が無い`];
  return kind === "操作" || kind === "入力"
    ? [`「${name}」の種別は「${kind}」なのに data-testid が無い`]
    : [];
};

/**
 * 目印を持つ要素を、構成要素にする。要素 ID は `data-repeat`、無ければ `data-testid` にする。
 *
 * @param marked - 目印を持つ要素
 * @returns 構成要素と、目印の書き方の誤りの文
 * @example
 * readMarkedElement({ name: "a", kind: "操作", testid: "a", ancestors: [] }).errors; // => []
 */
export function readMarkedElement({ ancestors, ...marked }: MarkedElement): Readonly<{
  element: NestedElement;
  errors: readonly string[];
}> {
  const { name = "", kind = "表示", repeat, testid } = marked;
  const id = repeat ?? testid;
  const mismatched = repeat !== undefined && testid !== undefined && !matchesShape(testid, repeat);
  return {
    element: {
      name,
      kind: isKind(kind) ? kind : "表示",
      ...(id === undefined ? {} : { testid: id }),
      ancestors,
    },
    errors: [
      ...(isKind(kind) ? [] : [`「${name}」の data-kind「${kind}」は使えない`]),
      ...(testid === undefined ? missingTestidErrors(name, kind, repeat) : []),
      ...(mismatched
        ? [`「${name}」の data-testid「${testid}」が data-repeat「${repeat}」に合わない`]
        : []),
    ],
  };
}

/**
 * `data-repeat` の無い同じ名前の要素が、1 つの画面に 2 つ以上あるものの誤りを返す。
 *
 * @param elements - 1 つのページか状態の、目印を持つ要素
 * @returns 誤りの文
 * @example
 * duplicatedErrors([{ name: "a", ancestors: [] }, { name: "a", ancestors: [] }]).length; // => 1
 */
export function duplicatedErrors(elements: readonly MarkedElement[]): string[] {
  const names = elements.filter(({ repeat }) => repeat === undefined).map(({ name = "" }) => name);
  return [...new Set(names)].flatMap((name) => {
    const count = names.filter((other) => other === name).length;
    return count > 1
      ? [`「${name}」が ${count} 件ある。繰り返す要素には data-repeat を付ける`]
      : [];
  });
}

/**
 * 手で書く構成要素が、画面の要素の中にあるかを返す。名前か要素 ID の形で照らす。
 *
 * @param unbuilt - 手で書く構成要素
 * @param elements - 画面の要素
 * @returns あれば true
 * @example
 * isMarked({ screenId: "s", name: "a", kind: "表示", reason: "unimplemented", note: "" }, []); // => false
 */
export function isMarked(unbuilt: UnbuiltElement, elements: readonly MarkedElement[]): boolean {
  return elements.some(
    ({ name, testid }) =>
      name === unbuilt.name ||
      (unbuilt.testid !== undefined &&
        testid !== undefined &&
        matchesShape(testid, unbuilt.testid)),
  );
}
