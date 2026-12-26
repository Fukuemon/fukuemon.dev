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
