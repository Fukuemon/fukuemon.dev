/**
 * 撮影で開いた画面の目印（`data-element`）を読んで画面ごとの JSON に書き、そこから構成要素を組み立てて画面仕様書の表と照らす。
 * 組み立ては element-map.ts の関数を使う。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { visibleRects, type SnapshotViewportOption } from "./capture-screen-snapshots.ts";
import {
  duplicatedErrors,
  findInconsistencies,
  flattenNesting,
  insertUnbuiltElements,
  isMarked,
  mergeElementLists,
  readMarkedElement,
  scopeElement,
  type MarkedElement,
  type ScreenElement,
  type UnbuiltElement,
} from "./element-map.ts";
import type { SnapshotLocator } from "./element-locators.ts";

const MARKED_SELECTOR = "[data-element], [data-testid]";

/** 目印を読む範囲。Playwright の `Page` と `FrameLocator` をそのまま渡せる。 */
export type MarkedScope = {
  locator(selector: string): SnapshotLocator & {
    evaluateAll(pageFunction: (elements: Element[]) => MarkedElement[]): Promise<MarkedElement[]>;
  };
};

/** 画面の撮る状態。 */
export type CapturedStateSpec = Readonly<{
  stateId: string;
  viewports: readonly string[];
}>;

/** 状態と幅のキーごとの、目印を持つ要素。 */
export type CapturedStates = Readonly<Record<string, readonly MarkedElement[]>>;

/** 1 画面を組み立てる入力。 */
export type CapturedScreenInput = Readonly<{
  screenId: string;
  /** この要素とその配下だけを読む。ダイアログの画面で使う。 */
  root?: string | undefined;
  /** 撮るはずの状態と幅のキー。 */
  keys: readonly string[];
  /** 撮影が書いた JSON。無ければ持たない。 */
  states: CapturedStates | undefined;
  /** 撮れない構成要素。ほかの画面の分を含んでよい。 */
  unbuilt: readonly UnbuiltElement[];
  /** 親にしない構成要素の名前。 */
  skipped: readonly string[];
}>;

/** 画面仕様書の表の 1 行。 */
export type TableRow = Readonly<{ name: string; kind: string; testid?: string }>;

/**
 * 画面の状態と幅のキーを返す。
 *
 * @param screen - 画面の撮る状態
 * @returns `<stateId>.<viewport>` の並び
 * @example
 * stateKeys({ states: [{ stateId: "ready", viewports: ["desktop"] }] }); // => ["ready.desktop"]
 */
export function stateKeys(screen: Readonly<{ states: readonly CapturedStateSpec[] }>): string[] {
  return screen.states.flatMap(({ stateId, viewports }) =>
    viewports.map((viewport) => `${stateId}.${viewport}`),
  );
}

/** 目印か `data-testid` を持つ要素の属性を読む。ブラウザの中で実行するので、外の変数を使わない。 */
function readAttributes(elements: Element[]): MarkedElement[] {
  return elements.map((element) => {
    const ancestors: string[] = [];
    for (let node = element.parentElement; node !== null; node = node.parentElement) {
      const name = node.getAttribute("data-element");
      if (name !== null) ancestors.unshift(name);
    }
    const name = element.getAttribute("data-element");
    const kind = element.getAttribute("data-kind");
    const repeat = element.getAttribute("data-repeat");
    const testid = element.getAttribute("data-testid");
    return {
      ...(name === null ? {} : { name }),
      ...(kind === null ? {} : { kind }),
      ...(repeat === null ? {} : { repeat }),
      ...(testid === null ? {} : { testid }),
      ancestors,
    };
  });
}

/**
 * 画面に見えている、目印か `data-testid` を持つ要素を、文書の順に読む。
 * 見えているかは、座標を測るときと同じ判定にする。
 *
 * @param scope - 表示の状態を整えた後の Page か iframe の中
 * @param frame - 撮る画像の寸法
 * @returns 見えている要素
 * @example
 * const elements = await readVisibleElements(page, { name: "desktop", width: 1280, height: 800 });
 */
export async function readVisibleElements(
  scope: MarkedScope,
  frame: SnapshotViewportOption,
): Promise<MarkedElement[]> {
  const locator = scope.locator(MARKED_SELECTOR);
  const elements = await locator.evaluateAll(readAttributes);
  const visible: MarkedElement[] = [];
  for (const [index, element] of elements.entries()) {
    if ((await visibleRects(locator.nth(index), frame)).length > 0) visible.push(element);
  }
  return visible;
}

const screenFile = (dir: string, screenId: string) => join(dir, `${screenId}.json`);

const isCapturedStates = (value: unknown): value is CapturedStates =>
  typeof value === "object" && value !== null && Object.values(value).every(Array.isArray);

/**
 * 画面の JSON を読む。
 *
 * @param dir - JSON の置き場
 * @param screenId - 画面 ID
 * @returns 状態と幅ごとの要素。ファイルが無ければ undefined
 * @example
 * readCapturedScreen("captured-elements", "user-list");
 */
export function readCapturedScreen(dir: string, screenId: string): CapturedStates | undefined {
  const path = screenFile(dir, screenId);
  if (!existsSync(path)) return undefined;
  const states: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!isCapturedStates(states)) throw new Error(`撮影の JSON の形が違う: ${path}`);
  return states;
}

/**
 * 画面の JSON の、1 つの状態と幅を置き換える。`elements` を省くと、キーを消す。
 * 撮る前に消すと、撮れなかった状態に前の撮影の結果が残らない。
 *
 * @param dir - JSON の置き場。無ければ作る
 * @param screenId - 画面 ID
 * @param key - 状態と幅のキー
 * @param elements - 読んだ要素
 * @example
 * writeCapturedState("captured-elements", "user-list", "ready.desktop", []);
 */
export function writeCapturedState(
  dir: string,
  screenId: string,
  key: string,
  elements?: readonly MarkedElement[],
): void {
  const others = Object.entries(readCapturedScreen(dir, screenId) ?? {}).filter(
    ([name]) => name !== key,
  );
  const entries = elements === undefined ? others : [...others, [key, elements] as const];
  const sorted = Object.fromEntries([...entries].sort(([a], [b]) => a.localeCompare(b)));
  mkdirSync(dir, { recursive: true });
  writeFileSync(screenFile(dir, screenId), `${JSON.stringify(sorted, undefined, 2)}\n`);
}

/**
 * 撮影の結果と撮れない要素の一覧から、1 画面の構成要素を組み立てる。
 *
 * @param input - 画面の撮影の結果、一覧、親にしない要素
 * @returns 表の順の構成要素と、誤りの文
 * @example
 * buildCapturedScreen({ screenId: "s", keys: [], states: undefined, unbuilt: [], skipped: [] });
 * // => { elements: [], errors: [] }
 */
export function buildCapturedScreen(
  input: CapturedScreenInput,
): Readonly<{ elements: readonly ScreenElement[]; errors: readonly string[] }> {
  const { screenId, root, keys, skipped } = input;
  const states = input.states ?? {};
  const unbuilt = input.unbuilt.filter((element) => element.screenId === screenId);
  const errors: string[] = [];
  if (keys.length > 0 && input.states === undefined) {
    errors.push("撮影の JSON が無い。撮影してから実行する");
  }
  for (const key of keys) {
    if (input.states !== undefined && states[key] === undefined) {
      errors.push(`撮影の JSON に ${key} が無い。その状態を撮り直す`);
    }
  }
  for (const key of Object.keys(states)) {
    if (!keys.includes(key)) errors.push(`撮影の JSON に、撮らないはずの ${key} がある`);
  }
  const lists = keys.map((key) => {
    const marked = (states[key] ?? []).flatMap((element) => scopeElement(element, root, []));
    if (states[key] !== undefined && marked.length === 0) {
      errors.push(`${key} で目印が 1 つも読めない`);
    }
    const read = marked.map(readMarkedElement);
    errors.push(...read.flatMap((result) => result.errors), ...duplicatedErrors(marked));
    return flattenNesting(
      read.map((result) => result.element),
      [],
      skipped,
    );
  });
  for (const { name, field, values } of findInconsistencies(lists.flat())) {
    errors.push(`「${name}」の ${field} が状態によって違う（${values.join("、")}）`);
  }
  const all = Object.values(states).flat();
  for (const element of unbuilt) {
    if (isMarked(element, all)) {
      errors.push(
        `一覧の「${element.name}」が画面に出ている。apps/playground/e2e/screens/unrendered-elements.ts から消す`,
      );
    }
  }
  const { elements, missingAfter } = insertUnbuiltElements(mergeElementLists(lists), unbuilt);
  for (const name of missingAfter) errors.push(`一覧の after「${name}」が構成要素に無い`);
  return { elements, errors: [...new Set(errors)].map((error) => `${screenId}: ${error}`) };
}

/**
 * 組み立てた構成要素を、画面仕様書の表と照らす。名前、種別、要素 ID が過不足なく一致しなければ誤りにする。
 *
 * @param screenId - 画面 ID
 * @param elements - 組み立てた構成要素
 * @param rows - 表の行
 * @returns 誤りの文
 * @example
 * compareWithTable("s", [{ name: "a", kind: "表示" }], [{ name: "a", kind: "表示" }]); // => []
 */
export function compareWithTable(
  screenId: string,
  elements: readonly ScreenElement[],
  rows: readonly TableRow[],
): string[] {
  if (rows.length === 0) return [`${screenId}: 画面仕様書の構成要素の表に行が無い`];
  const errors = rows.flatMap((row) => {
    const element = elements.find(({ name }) => name === row.name);
    if (element === undefined) {
      return [`表の「${row.name}」が、撮影の目印にも一覧にも無い`];
    }
    const testid = element.testid ?? "";
    const expected = row.testid ?? "";
    return [
      ...(element.kind === row.kind
        ? []
        : [`「${row.name}」の種別が表と違う（表 ${row.kind}、画面 ${element.kind}）`]),
      ...(testid === expected
        ? []
        : [`「${row.name}」の要素 ID が表と違う（表 ${expected}、画面 ${testid}）`]),
    ];
  });
  const extra = elements
    .filter(({ name }) => !rows.some((row) => row.name === name))
    .map(({ name }) => `「${name}」が表に無い`);
  return [...errors, ...extra].map((error) => `${screenId}: ${error}`);
}
