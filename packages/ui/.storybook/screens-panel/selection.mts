/**
 * Storybook の仕様パネルで、Story の中でクリックした要素から、画面仕様の `## 構成要素` の表の行を選ぶ処理の雛形。
 *
 * 利用者のリポジトリへ写して使う。探し方は撮影のヘルパーと同じ `../playwright/element-locators.mts` から作るので、
 * 写すときは `assets/adapters/` の `storybook/` と `playwright/` の並びを保つか、import のパスを写した先に合わせる。
 * DOM を直接触らず、`SelectionDom` の型で受けるので、プレビュー（preview.ts）からも node のテストからも呼べる。
 *
 * 行を探す範囲と順は、撮影のヘルパー（`../playwright/capture-screen-snapshots.mts`）と同じにする。
 *   0. 画面の `kind` が `dialog` のときだけ、見えているダイアログの中で探す。ダイアログが 0 件か 2 件以上なら、どの行も選ばない
 *   1. 要素 ID（data-testid）の列に値がある行は、要素 ID だけで探す
 *   2. 要素 ID が空の行は、`[data-element="<構成要素名>"]` が範囲の中の DOM にあれば、それだけで探す
 *      スクロールする祖先に全て隠れる要素は、ほかに見えている要素があれば除く
 *      `data-repeat` を持つ要素は、繰り返す要素なので 2 つ目からを除く。`data-repeat` の無い要素が 2 つ目以降に残れば、撮影と同じくあいまいになる
 *   3. どちらも無い行は、名前と種別から推したロールと文言で、名前を完全一致で探す。
 *      親を持つ行は、親の行の要素の中だけで探し、親が 1 つに決まらなければ、当たらない行にする
 *   4. 最初に 1 件以上当たった探し方の要素を使う。動的な部分（`{id}`）を持つ要素 ID は、DOM の順で先頭の要素だけを使う
 * クリックした要素から祖先へたどり、行の探し方に当たる最初の要素で行を決める。
 * 同じ要素に 2 つ以上の行が当たるときは、1 つに決めずに、行ごとに当たった見えている要素の数を付けて候補として返す。
 * 動的な部分を持たない行に見えている要素が 2 つ以上当たるときは、撮影が止まるのと同じく行を選ばず、あいまいとして件数を返す。
 * 共有するのは探し方の順、範囲、動的な要素 ID の規則である。ロールと名前と見えているかの判定は、プレビュー（preview.ts）が DOM で近似する。
 */
import {
  buildCandidateLocators,
  isDynamicTestId,
  toDataElementSelector,
  type ScreenElementSelectorSpec,
  type SnapshotLocator,
  type SnapshotRole,
  type SnapshotScope,
} from "../playwright/element-locators.mts";

/** 画面仕様の `## 構成要素` の表の 1 行。撮影のヘルパーの `ScreenElementSelectorSpec` と同じ。 */
export type SelectableElement = ScreenElementSelectorSpec;

/** 画面の Markdown の frontmatter の `kind`。 */
export type ScreenKind = "screen" | "dialog" | "layout";

/**
 * 1 つの行を探す方法。撮影のヘルパーが作る Locator と 1 対 1 に対応する。
 * 名前と文言は、Playwright の `exact: true` と同じく完全一致で探す。
 */
export type SelectorStrategy =
  | { by: "css"; selector: string }
  | { by: "role"; role: SnapshotRole; name?: string }
  | { by: "label"; text: string }
  | { by: "placeholder"; text: string }
  | { by: "text"; text: string };

/**
 * 行の探し方を当てる DOM。プレビューは実際の DOM で、テストは作り物の木で実装する。
 * `within` は探す範囲の要素で、`undefined` は文書の全体を表す。
 */
export type SelectionDom<N> = {
  /** 探し方に当たる見えている要素を、文書の順で返す。 */
  query(strategy: SelectorStrategy, within: N | undefined): N[];
  /** セレクターに当たる要素が、見えているかによらず範囲の中の DOM にあるか。 */
  exists(selector: string, within: N | undefined): boolean;
  /** 要素の一部でも、スクロールする祖先の見えている範囲に入っているか。 */
  isInView(node: N): boolean;
  /** 見えているダイアログ（`role="dialog"`、`role="alertdialog"`、開いた `<dialog>`）を、文書の順で返す。 */
  visibleDialogs(): N[];
};

/** 行ごとの、探し方に当たった要素。`error` は、どこで探すかを決められなかったとき。 */
export type ResolvedRow<N> = { kind: "nodes"; nodes: N[] } | { kind: "error"; detail: string };

/** 候補の 1 行。`matches` が 2 以上の行は、選んでもあいまいとして扱う。 */
export type Candidate = { name: string; matches: number };

/**
 * クリックから選んだ結果。`ambiguous` は、押した要素に当たる行の探し方に、見えている要素が 2 つ以上当たったとき。
 * `matches` はその数で、行は選ばない。
 * `candidates` は、押した要素に 2 つ以上の行が当たったとき。行ごとに、その行の探し方に当たった見えている要素の数を持つ。
 */
export type SelectionResult =
  | { kind: "found"; name: string }
  | { kind: "ambiguous"; name: string; matches: number }
  | { kind: "candidates"; candidates: Candidate[] }
  | { kind: "none" };

/** プレビューとパネルの間で送る通知の名前。 */
export const PANEL_EVENTS = {
  /** パネルからプレビューへ。選択のモードの切り替えと、今の Story の画面の種類と行。 */
  mode: "screens-panel/mode",
  /** プレビューからパネルへ。クリックから選んだ結果。 */
  selected: "screens-panel/selected",
} as const;

/** パネルからプレビューへ送る、選択のモードの通知。 */
export type ModeMessage = {
  storyId: string;
  selecting: boolean;
  screenKind: ScreenKind;
  elements: readonly SelectableElement[];
};

/** プレビューからパネルへ送る、選んだ結果の通知。 */
export type SelectedMessage = {
  storyId: string;
  result: SelectionResult;
};

const recordedStrategies = new WeakMap<SnapshotLocator, SelectorStrategy>();

/**
 * 行の探し方を、撮影のヘルパーの `buildCandidateLocators` と同じ順に並べる。
 * Locator の代わりに探し方を記録する起点を渡して、撮影と同じ探し方を同期の値として取り出す。
 *
 * @param element - 構成要素の表の 1 行
 * @returns 試す順の探し方
 * @example
 * selectorStrategies({ name: "「登録する」ボタン", kind: "操作" });
 * // => [{ by: "css", selector: '[data-element="「登録する」ボタン"]' }, { by: "role", role: "button", name: "登録する" }, { by: "role", role: "link", name: "登録する" }]
 */
export function selectorStrategies(element: SelectableElement): SelectorStrategy[] {
  return buildCandidateLocators(recordingScope(), element).flatMap((locator) => {
    const strategy = recordedStrategies.get(locator);
    return strategy === undefined ? [] : [strategy];
  });
}

function recordingScope(): SnapshotScope {
  return {
    locator: (selector) => recordingLocator({ by: "css", selector }),
    getByRole: (role, options) => recordingLocator(options === undefined ? { by: "role", role } : { by: "role", role, name: options.name }),
    getByLabel: (text) => recordingLocator({ by: "label", text }),
    getByPlaceholder: (text) => recordingLocator({ by: "placeholder", text }),
    getByText: (text) => recordingLocator({ by: "text", text }),
  };
}

function recordingLocator(strategy: SelectorStrategy): SnapshotLocator {
  const notQueryable = (): Promise<never> => Promise.reject(new Error("探し方を記録するだけの Locator は DOM を探せない"));
  const locator: SnapshotLocator = {
    count: notQueryable,
    nth: () => locator,
    isVisible: notQueryable,
    boundingBox: notQueryable,
    ...recordingScope(),
  };
  recordedStrategies.set(locator, strategy);
  return locator;
}

/**
 * 行ごとに、探し方に当たる見えている要素を求める。範囲と探し方の順は撮影のヘルパーと同じにする。
 *
 * @param dom - 行の探し方を当てる DOM
 * @param elements - 構成要素の表の行。親を子より前に並べる
 * @param screenKind - 画面の種類。`dialog` のときだけ、見えているダイアログの中で探す
 * @returns 行の名前から、当たった要素への対応
 * @example
 * resolveRows(dom, [{ name: "「登録する」ボタン", kind: "操作", testid: "user-create-dialog-submit" }], "dialog");
 * // => Map { "「登録する」ボタン" => { kind: "nodes", nodes: [<button>] } }
 */
export function resolveRows<N>(
  dom: SelectionDom<N>,
  elements: readonly SelectableElement[],
  screenKind: ScreenKind,
): Map<string, ResolvedRow<N>> {
  const scope = screenKind === "dialog" ? dialogScope(dom) : { kind: "scope" as const, within: undefined };
  const result = new Map<string, ResolvedRow<N>>();
  for (const element of elements) {
    result.set(element.name, scope.kind === "error" ? scope : resolveRow(dom, element, scope.within, result));
  }
  return result;
}

type DialogScope<N> = { kind: "scope"; within: N | undefined } | { kind: "error"; detail: string };

function dialogScope<N>(dom: SelectionDom<N>): DialogScope<N> {
  const dialogs = dom.visibleDialogs();
  const [only] = dialogs;
  if (only === undefined) return { kind: "error", detail: "見えているダイアログが無い" };
  if (dialogs.length > 1) return { kind: "error", detail: `見えているダイアログが ${String(dialogs.length)} 件ある` };
  return { kind: "scope", within: only };
}

function resolveRow<N>(
  dom: SelectionDom<N>,
  element: SelectableElement,
  within: N | undefined,
  resolved: ReadonlyMap<string, ResolvedRow<N>>,
): ResolvedRow<N> {
  const hasTestId = element.testid !== undefined && element.testid.length > 0;
  const firstInDomOrder = element.testid !== undefined && isDynamicTestId(element.testid);
  const dataElement = toDataElementSelector(element.name);
  if (!hasTestId && dom.exists(dataElement, within)) {
    const nodes = dom.query({ by: "css", selector: dataElement }, within);
    const repeated = dom.query({ by: "css", selector: `${dataElement}[data-repeat]` }, within);
    // limit: パネルで選んだ後にスクロールして全て隠れた要素も示せるように、見えている要素が無ければ隠れた要素を使う。撮影はその要素を出ないものとして扱う
    const inView = nodes.filter((node) => dom.isInView(node));
    const candidates = inView.length > 0 ? inView : nodes;
    return { kind: "nodes", nodes: candidates.filter((node, index) => index === 0 || !repeated.includes(node)) };
  }
  const parentNodes = element.parent === undefined ? [] : nodesOf(resolved.get(element.parent));
  const [parentNode] = parentNodes;
  const missingParent = element.parent !== undefined && parentNodes.length !== 1;
  if (!hasTestId && missingParent) return { kind: "nodes", nodes: [] };
  const searchWithin = hasTestId ? within : (parentNode ?? within);
  for (const strategy of selectorStrategies(element)) {
    const nodes = dom.query(strategy, searchWithin);
    const [first] = nodes;
    if (first === undefined) continue;
    return { kind: "nodes", nodes: firstInDomOrder ? [first] : nodes };
  }
  return { kind: "nodes", nodes: [] };
}

/**
 * クリックした要素から祖先へたどり、行の探し方に当たる最初の要素で行を選ぶ。
 * 子のアイコンや文字を押しても、行に当たる親のボタンを選ぶ。
 *
 * @param path - クリックした要素を先頭に、祖先を順に並べた配列
 * @param rows - `resolveRows` の結果
 * @returns 選んだ行。同じ要素に 2 つ以上の行が当たれば行ごとの件数を付けた候補、行に見えている要素が 2 つ以上当たればあいまい、どの行にも当たらなければ `none`
 * @example
 * pickSelection([icon, button, footer], rows);
 * // => { kind: "found", name: "「登録する」ボタン" }
 */
export function pickSelection<N>(path: readonly N[], rows: ReadonlyMap<string, ResolvedRow<N>>): SelectionResult {
  for (const node of path) {
    const names: string[] = [];
    for (const [name, row] of rows) {
      if (row.kind === "nodes" && row.nodes.includes(node)) names.push(name);
    }
    const [only] = names;
    if (only === undefined) continue;
    if (names.length > 1) return { kind: "candidates", candidates: names.map((name) => ({ name, matches: nodesOf(rows.get(name)).length })) };
    return chooseCandidate({ name: only, matches: nodesOf(rows.get(only)).length });
  }
  return { kind: "none" };
}

/**
 * 1 つに決まった行を、当たった要素の数で `found` か `ambiguous` にする。パネルで候補から 1 行を選ぶときにも使う。
 *
 * @param candidate - 候補の 1 行と、その行に当たった見えている要素の数
 * @returns 要素の数が 2 以上なら `ambiguous`、1 なら `found`
 * @example
 * chooseCandidate({ name: "「保存」ボタン", matches: 2 });
 * // => { kind: "ambiguous", name: "「保存」ボタン", matches: 2 }
 */
export function chooseCandidate(candidate: Candidate): Extract<SelectionResult, { kind: "found" | "ambiguous" }> {
  return candidate.matches > 1 ? { kind: "ambiguous", ...candidate } : { kind: "found", name: candidate.name };
}

/**
 * 行に当たった要素を返す。どこで探すかを決められなかった行は、空の配列を返す。
 *
 * @param row - `resolveRows` の結果の 1 行
 * @returns 行に当たった見えている要素
 * @example
 * nodesOf({ kind: "error", detail: "見えているダイアログが無い" });
 * // => []
 */
export function nodesOf<N>(row: ResolvedRow<N> | undefined): N[] {
  return row?.kind === "nodes" ? row.nodes : [];
}

/**
 * プレビューから届いた通知を、今パネルが表示している Story のものとして受けるかを判定する。
 * 別の Story の通知は、Story を切り替えた直後に遅れて届くことがあるので受けない。
 *
 * @param currentStoryId - パネルが表示している Story の ID
 * @param message - プレビューから届いた通知
 * @returns 受けるなら true
 * @example
 * acceptsSelection("screens-users--dialog-form", { storyId: "screens-users--list-initial", result: { kind: "none" } });
 * // => false
 */
export function acceptsSelection(currentStoryId: string | undefined, message: unknown): message is SelectedMessage {
  if (currentStoryId === undefined || !isRecord(message)) return false;
  return message["storyId"] === currentStoryId && isSelectionResult(message["result"]);
}

/**
 * パネルから届いた選択のモードの通知を、プレビューが今描いている Story のものとして受けるかを判定する。
 *
 * @param currentStoryId - プレビューが描いている Story の ID
 * @param message - パネルから届いた通知
 * @returns 受けるなら true
 * @example
 * acceptsMode("screens-users--dialog-form", { storyId: "screens-users--dialog-form", selecting: true, screenKind: "dialog", elements: [] });
 * // => true
 */
export function acceptsMode(currentStoryId: string | undefined, message: unknown): message is ModeMessage {
  if (currentStoryId === undefined || !isRecord(message)) return false;
  const elements = message["elements"];
  return (
    message["storyId"] === currentStoryId &&
    typeof message["selecting"] === "boolean" &&
    (message["screenKind"] === "screen" || message["screenKind"] === "dialog" || message["screenKind"] === "layout") &&
    Array.isArray(elements) &&
    elements.every((element) => isRecord(element) && typeof element["name"] === "string" && typeof element["kind"] === "string")
  );
}

function isSelectionResult(value: unknown): value is SelectionResult {
  if (!isRecord(value)) return false;
  switch (value["kind"]) {
    case "found":
      return typeof value["name"] === "string";
    case "ambiguous":
      return typeof value["name"] === "string" && typeof value["matches"] === "number";
    case "candidates":
      return (
        Array.isArray(value["candidates"]) &&
        value["candidates"].every((item) => isRecord(item) && typeof item["name"] === "string" && typeof item["matches"] === "number")
      );
    case "none":
      return true;
    default:
      return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
