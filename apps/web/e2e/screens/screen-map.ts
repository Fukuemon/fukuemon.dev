/**
 * ビルドした HTML の目印（`data-element`）から、画面仕様書の対応表を組み立てて標準出力に出す。
 * `agent-harness.json` の `screens.map_command` が、Web をビルドした後に呼ぶ。
 *
 * 使い方: node apps/web/e2e/screens/screen-map.ts
 * 終了コード: 0 は対応表を出した、1 は目印と画面仕様書か一覧が食い違う（標準エラーに 1 行ずつ出す）
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse, type DefaultTreeAdapterTypes } from "parse5";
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
} from "@fukuemon/e2e/screens/elements";

import {
  buildCapturedScreen,
  checkScreenList,
  readCapturedScreen,
  stateKeys,
} from "@fukuemon/e2e/screens/captured-elements";

import {
  CAPTURED_ELEMENTS_DIR,
  PLAYGROUND_SCREENS,
  PLAYGROUND_SPECS_DIR,
  UNRENDERED_LIST_PATH,
} from "../../../playground/e2e/screens/captured-states.ts";
import {
  SKIPPED_PARENTS,
  UNRENDERED_ELEMENTS,
} from "../../../playground/e2e/screens/unrendered-elements.ts";
import { UNBUILT_ELEMENTS } from "./unbuilt-elements.ts";

const DIST_DIR = "apps/web/dist/";

/** 画面の設定。 */
export type ScreenConfig = Readonly<{
  screenId: string;
  /** リポジトリのルートからの、画面仕様書のパス。 */
  markdown: string;
  /** `apps/web/dist/` からの、読むページのパス。順に並びをまとめる。 */
  pages: readonly string[];
  /** この並びの要素とその配下だけを読む。無い画面は、全ての画面のルート要素とその配下を除いて読む。 */
  roots?: readonly string[];
  source: Readonly<{ route: string }> | Readonly<{ components: readonly string[] }>;
}>;

/**
 * 撮影の結果から表を組む画面のうち、対応表に出さない画面。
 * constraint: 生成の印の無い表を持つ画面を対応表に出すと CI が誤りになるので、そういう画面はここに並べる
 */
const UNSWITCHED_SCREENS: readonly string[] = [];

/** 親を持たせない構成要素。 */
export type TopLevelElement = Readonly<{ screenId: string; name: string; reason: string }>;

/** 対応表を組み立てる入力。 */
export type BuildInput = Readonly<{
  screens: readonly ScreenConfig[];
  /** `apps/web/dist/` からのページのパスと HTML。無いページは持たない。 */
  pages: ReadonlyMap<string, string>;
  /** 画面 ID と、画面仕様書の表の構成要素の名前。画面仕様書が無い画面は持たない。 */
  tableNames: ReadonlyMap<string, readonly string[]>;
  unbuilt: readonly UnbuiltElement[];
  topLevel: readonly TopLevelElement[];
}>;

/** 対応表の 1 画面分。 */
export type ScreenEntry = ScreenConfig["source"] &
  Readonly<{ elements: readonly ScreenElement[]; elementsSource: "code" }>;

export type BuildResult =
  | Readonly<{
      ok: true;
      map: Readonly<{ version: 1; screens: Readonly<Record<string, ScreenEntry>> }>;
    }>
  | Readonly<{ ok: false; errors: readonly string[] }>;

const LAYOUT_ROOTS = ["サイトヘッダー", "下のバー", "「表示」の面"];
const LAYOUT_SCREEN = "site-layout";

const LAYOUT_PAGES = [
  "404.html",
  "articles/index.html",
  "series/article-elements/index.html",
  "articles/article-elements/body-and-figure/index.html",
  "articles/article-elements/playground-sql/index.html",
  "playground/index.html",
  "index.html",
];

const SCREENS: readonly ScreenConfig[] = [
  {
    screenId: LAYOUT_SCREEN,
    markdown: "docs/screens/site/site-layout.md",
    pages: LAYOUT_PAGES,
    roots: LAYOUT_ROOTS,
    source: { route: "apps/web/src/layouts/SiteLayout.astro" },
  },
  {
    screenId: "not-found",
    markdown: "docs/screens/site/not-found.md",
    pages: ["404.html"],
    source: { route: "apps/web/src/pages/404.astro" },
  },
  {
    screenId: "article-list",
    markdown: "docs/screens/articles/article-list.md",
    pages: ["articles/index.html"],
    source: { route: "apps/web/src/pages/articles/index.astro" },
  },
  {
    screenId: "series-detail",
    markdown: "docs/screens/articles/series-detail.md",
    pages: ["series/article-elements/index.html"],
    source: { route: "apps/web/src/pages/series/[series].astro" },
  },
  {
    screenId: "article-detail",
    markdown: "docs/screens/articles/article-detail.md",
    pages: [
      "articles/article-elements/body-and-figure/index.html",
      "articles/article-elements/playground-sql/index.html",
    ],
    source: { route: "apps/web/src/pages/articles/[...slug].astro" },
  },
  {
    screenId: "playground-list",
    markdown: "docs/screens/site/playground-list.md",
    pages: ["playground/index.html"],
    source: { route: "apps/web/src/pages/playground/index.astro" },
  },
  {
    screenId: "top-garden",
    markdown: "docs/screens/site/top-garden.md",
    pages: ["index.html"],
    source: { route: "apps/web/src/pages/index.astro" },
  },
  {
    screenId: "site-settings-dialog",
    markdown: "docs/screens/site/site-settings-dialog.md",
    pages: ["index.html"],
    roots: ["ダイアログ本体"],
    source: { components: ["apps/web/src/features/site-settings/SiteSettingsPopover.astro"] },
  },
];

const TOP_LEVEL_ELEMENTS: readonly TopLevelElement[] = [
  {
    screenId: "top-garden",
    name: "外部アカウントリンク",
    reason:
      "押せる範囲の余白を左に戻しているので、通常ページ表示でプロフィールセクションの外に 10px はみ出る",
  },
];

type ParentNode = DefaultTreeAdapterTypes.ParentNode;

/** 要素の属性を、目印を持つ要素にする。目印も `data-testid` も無ければ空。 */
const toMarked = (
  attributes: ReadonlyMap<string, string>,
  ancestors: readonly string[],
): MarkedElement[] => {
  const fields = Object.entries({
    name: attributes.get("data-element"),
    kind: attributes.get("data-kind"),
    repeat: attributes.get("data-repeat"),
    testid: attributes.get("data-testid"),
  }).filter(([, value]) => value !== undefined);
  return attributes.has("data-element") || attributes.has("data-testid")
    ? [{ ...Object.fromEntries(fields), ancestors }]
    : [];
};

/** 目印か `data-testid` を持つ要素を、文書の順に並べる。 */
const collectElements = (node: ParentNode, ancestors: readonly string[]): MarkedElement[] =>
  node.childNodes.flatMap((child) => {
    if (!("tagName" in child)) return [];
    const attributes = new Map(child.attrs.map(({ name, value }) => [name, value]));
    const name = attributes.get("data-element");
    const inner = name === undefined ? ancestors : [...ancestors, name];
    return [...toMarked(attributes, ancestors), ...collectElements(child, inner)];
  });

const buildScreen = (
  screen: ScreenConfig,
  input: BuildInput,
  parsed: ReadonlyMap<string, readonly MarkedElement[]>,
): Readonly<{ entry: ScreenEntry; errors: readonly string[] }> => {
  const { screenId } = screen;
  const errors: string[] = [];
  const allRoots = input.screens.flatMap(({ roots }) => roots ?? []);
  const topLevel = input.topLevel
    .filter((element) => element.screenId === screenId)
    .map((element) => element.name);
  const unbuilt = input.unbuilt.filter((element) => element.screenId === screenId);
  const all: MarkedElement[] = [];
  const pages = screen.pages.map((page) => {
    const elements = parsed.get(page);
    if (elements === undefined) {
      errors.push(`${DIST_DIR}${page} が無い`);
      return [];
    }
    all.push(...elements);
    const inScope = elements.flatMap((element) =>
      (screen.roots ?? [undefined]).flatMap((root) => scopeElement(element, root, allRoots)),
    );
    const read = inScope.map(readMarkedElement);
    errors.push(...read.flatMap((result) => result.errors), ...duplicatedErrors(inScope));
    return flattenNesting(
      read.map((result) => result.element),
      topLevel,
      [],
    );
  });
  for (const { name, field, values } of findInconsistencies(pages.flat())) {
    errors.push(`「${name}」の ${field} が場所によって違う（${values.join("、")}）`);
  }
  for (const element of unbuilt) {
    if (isMarked(element, all)) {
      errors.push(
        `一覧の「${element.name}」がビルドした HTML に出ている。apps/web/e2e/screens/unbuilt-elements.ts から消す`,
      );
    }
  }
  const { elements, missingAfter } = insertUnbuiltElements(mergeElementLists(pages), unbuilt);
  for (const name of missingAfter) errors.push(`一覧の after「${name}」が構成要素に無い`);
  for (const name of topLevel) {
    if (!elements.some((element) => element.name === name)) {
      errors.push(`例外「${name}」が構成要素に無い`);
    }
  }
  return {
    entry: { ...screen.source, elements, elementsSource: "code" },
    errors: [...new Set(errors)].map((error) => `${screenId}: ${error}`),
  };
};

/** 画面仕様書が無いか、表の名前が構成要素に無いときの誤り。 */
const tableErrors = (
  { screenId, markdown }: ScreenConfig,
  names: readonly string[] | undefined,
  elements: readonly ScreenElement[],
): string[] => {
  if (names === undefined) return [`${screenId}: ${markdown} が無い`];
  const known = new Set(elements.map((element) => element.name));
  return names
    .filter((name) => !known.has(name))
    .map(
      (name) =>
        `${screenId}: 構成要素「${name}」の目印がビルドした HTML に無い。コードの data-element を戻す。意図して消したなら、${markdown} の表の行を消す`,
    );
};

/**
 * ビルドした HTML と画面仕様書の表の名前から、対応表を組み立てる。
 *
 * @param input - 画面の設定、HTML、表の名前、一覧、例外
 * @returns 対応表。目印と画面仕様書か一覧が食い違うときは、全ての誤りの文
 * @example
 * buildScreenMap({ screens: [], pages: new Map(), tableNames: new Map(), unbuilt: [], topLevel: [] });
 * // => { ok: true, map: { version: 1, screens: {} } }
 */
export function buildScreenMap(input: BuildInput): BuildResult {
  const parsed = new Map(
    [...input.pages].map(([page, html]) => [page, collectElements(parse(html), [])]),
  );
  const built = input.screens.map((screen) => ({
    screen,
    ...buildScreen(screen, input, parsed),
  }));
  const layout = built.find(({ screen }) => screen.screenId === LAYOUT_SCREEN);
  const errors = built.flatMap(({ screen, entry, errors: own }) => [
    ...own,
    ...tableErrors(screen, input.tableNames.get(screen.screenId), [
      ...entry.elements,
      ...(layout?.entry.elements ?? []),
    ]),
  ]);
  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    map: {
      version: 1,
      screens: Object.fromEntries(built.map(({ screen, entry }) => [screen.screenId, entry])),
    },
  };
}

/**
 * 画面仕様書の `## 構成要素` の表の「構成要素」列を読む。
 *
 * @param markdown - 画面仕様書の全文
 * @returns 表の行の順の名前。表が無ければ空
 * @example
 * readTableNames("## 構成要素\n\n| 構成要素 | 種別 |\n| --- | --- |\n| 見出し | 表示 |\n"); // => ["見出し"]
 */
export function readTableNames(markdown: string): string[] {
  const lines = markdown.split(/\r?\n/);
  const start = lines.indexOf("## 構成要素");
  if (start === -1) return [];
  const section = lines.slice(start + 1);
  const end = section.findIndex((line) => line.startsWith("## "));
  const [header, , ...rows] = section
    .slice(0, end === -1 ? undefined : end)
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
  const column = header?.indexOf("構成要素") ?? -1;
  if (column === -1) return [];
  return rows.flatMap((cells) => cells[column] ?? []);
}

/** 撮影の結果から、切り替えた画面の対応表を組む。切り替えた画面が無ければ、ファイルを読まない。 */
const buildCapturedEntries = (root: string) => {
  const built = PLAYGROUND_SCREENS.filter(
    ({ screenId }) => !UNSWITCHED_SCREENS.includes(screenId),
  ).map((screen) => {
    const { elements, errors } = buildCapturedScreen({
      screenId: screen.screenId,
      root: screen.root,
      keys: stateKeys(screen),
      states: readCapturedScreen(`${root}${CAPTURED_ELEMENTS_DIR}`, screen.screenId),
      unbuilt: UNRENDERED_ELEMENTS,
      skipped: SKIPPED_PARENTS,
      unbuiltListPath: UNRENDERED_LIST_PATH,
    });
    const entry: ScreenEntry = { ...screen.source, elements, elementsSource: "code" };
    return { screenId: screen.screenId, entry, errors };
  });
  return {
    entries: built.map(({ screenId, entry }) => [screenId, entry] as const),
    errors: built.flatMap(({ errors }) => errors),
  };
};

const main = () => {
  const root = fileURLToPath(new URL("../../../../", import.meta.url));
  const read = (path: string) =>
    existsSync(`${root}${path}`) ? readFileSync(`${root}${path}`, "utf8") : undefined;
  const pages = new Map(
    [...new Set(SCREENS.flatMap((screen) => screen.pages))].flatMap((page) => {
      const html = read(`${DIST_DIR}${page}`);
      return html === undefined ? [] : [[page, html] as const];
    }),
  );
  const tableNames = new Map(
    SCREENS.flatMap(({ screenId, markdown }) => {
      const text = read(markdown);
      return text === undefined ? [] : [[screenId, readTableNames(text)] as const];
    }),
  );
  const result = buildScreenMap({
    screens: SCREENS,
    pages,
    tableNames,
    unbuilt: UNBUILT_ELEMENTS,
    topLevel: TOP_LEVEL_ELEMENTS,
  });
  const captured = buildCapturedEntries(root);
  const specIds = readdirSync(`${root}${PLAYGROUND_SPECS_DIR}`)
    .filter((file) => file.endsWith(".md"))
    .map((file) => file.slice(0, -".md".length));
  // constraint: CI は check-elements.mts を実行しない。撮る画面の一覧の過不足は、ここで確かめる
  const listErrors = checkScreenList(
    PLAYGROUND_SCREENS,
    specIds,
    UNRENDERED_ELEMENTS.map(({ screenId }) => screenId),
  );
  if (result.ok && captured.errors.length === 0 && listErrors.length === 0) {
    const screens = { ...result.map.screens, ...Object.fromEntries(captured.entries) };
    process.stdout.write(`${JSON.stringify({ ...result.map, screens }, undefined, 2)}\n`);
    return;
  }
  const errors = [...(result.ok ? [] : result.errors), ...captured.errors, ...listErrors];
  process.stderr.write(`${errors.join("\n")}\n`);
  process.exitCode = 1;
};

const invoked = process.argv[1];
if (invoked !== undefined && resolve(invoked) === fileURLToPath(import.meta.url)) main();
