/**
 * ビルドした HTML の目印（`data-element`）から、画面仕様書の対応表を組み立てて標準出力に出す。
 * `agent-harness.json` の `screens.map_command` が、Web をビルドした後に呼ぶ。
 *
 * 使い方: node apps/web/e2e/screens/screen-map.ts
 * 終了コード: 0 は対応表を出した、1 は目印と画面仕様書か一覧が食い違う（標準エラーに 1 行ずつ出す）
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse, type DefaultTreeAdapterTypes } from "parse5";
import {
  findInconsistencies,
  flattenNesting,
  insertUnbuiltElements,
  mergeElementLists,
  type ElementKind,
  type NestedElement,
  type ScreenElement,
  type UnbuiltElement,
} from "@fukuemon/e2e/screens/elements";

import { UNBUILT_ELEMENTS } from "./unbuilt-elements.ts";

const DIST_DIR = "apps/web/dist/";

/** 画面の設定。 */
export type ScreenConfig = Readonly<{
  screenId: string;
  /** リポジトリのルートからの、画面仕様書のパス。 */
  markdown: string;
  /** `apps/web/dist/` からの、読むページのパス。順に並びをまとめる。 */
  pages: readonly string[];
  /** この要素とその配下だけを読む。無い画面は、全ての画面のルート要素とその配下を除いて読む。 */
  root?: string;
  source: Readonly<{ route: string }> | Readonly<{ components: readonly string[] }>;
}>;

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

const HEADER_ROOT = "サイトヘッダー";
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
    root: HEADER_ROOT,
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
    root: "ダイアログ本体",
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

/** 目印か `data-testid` を持つ要素。文書の順に並べる。 */
type HtmlElement = Readonly<{
  attributes: ReadonlyMap<string, string>;
  /** 目印を持つ祖先の名前。外側から内側の順。 */
  ancestors: readonly string[];
}>;

type ParentNode = DefaultTreeAdapterTypes.ParentNode;

const collectElements = (node: ParentNode, ancestors: readonly string[]): HtmlElement[] =>
  node.childNodes.flatMap((child) => {
    if (!("tagName" in child)) return [];
    const attributes = new Map(child.attrs.map(({ name, value }) => [name, value]));
    const name = attributes.get("data-element");
    const inner = name === undefined ? ancestors : [...ancestors, name];
    const own =
      name !== undefined || attributes.has("data-testid") ? [{ attributes, ancestors }] : [];
    return [...own, ...collectElements(child, inner)];
  });

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const matchesShape = (testid: string, shape: string) => {
  const pattern = shape
    .split(/\{[^}]*\}/)
    .map(escapeRegExp)
    .join(".+");
  return new RegExp(`^${pattern}$`).test(testid);
};

const isKind = (value: string): value is ElementKind =>
  value === "表示" || value === "入力" || value === "操作";

/** 要素の目印の並びを、画面が読む範囲なら、ルート要素を起点にした祖先にして返す。範囲の外は空。 */
const scoped = (
  element: HtmlElement,
  root: string | undefined,
  roots: readonly string[],
): HtmlElement[] => {
  const name = element.attributes.get("data-element");
  if (name === undefined) return [];
  const path = [...element.ancestors, name];
  if (root === undefined) return path.some((step) => roots.includes(step)) ? [] : [element];
  const start = path.indexOf(root);
  return start === -1 ? [] : [{ ...element, ancestors: element.ancestors.slice(start) }];
};

type ElementResult = Readonly<{ element: NestedElement; errors: readonly string[] }>;

/** 要素 ID を決める `data-testid` が無いと、表に実在しない ID か空欄が出るものの誤り。 */
const missingTestidErrors = (name: string, kind: string, repeat: string | undefined): string[] => {
  if (repeat !== undefined) return [`「${name}」に data-repeat があるのに data-testid が無い`];
  return kind === "操作" || kind === "入力"
    ? [`「${name}」の種別は「${kind}」なのに data-testid が無い`]
    : [];
};

const readElement = ({ attributes, ancestors }: HtmlElement): ElementResult => {
  const name = attributes.get("data-element") ?? "";
  const kind = attributes.get("data-kind") ?? "表示";
  const repeat = attributes.get("data-repeat");
  const testid = attributes.get("data-testid");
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
};

/** `data-repeat` の無い同じ名前の要素が、1 つのページに 2 つ以上あるものの誤り。 */
const duplicatedErrors = (elements: readonly HtmlElement[]): string[] => {
  const names = elements
    .filter(({ attributes }) => !attributes.has("data-repeat"))
    .map(({ attributes }) => attributes.get("data-element") ?? "");
  return [...new Set(names)].flatMap((name) => {
    const count = names.filter((other) => other === name).length;
    return count > 1
      ? [`「${name}」が ${count} 件ある。繰り返す要素には data-repeat を付ける`]
      : [];
  });
};

const isInHtml = (unbuilt: UnbuiltElement, elements: readonly HtmlElement[]) =>
  elements.some(({ attributes }) => {
    const testid = attributes.get("data-testid");
    return (
      attributes.get("data-element") === unbuilt.name ||
      (unbuilt.testid !== undefined && testid !== undefined && matchesShape(testid, unbuilt.testid))
    );
  });

const buildScreen = (
  screen: ScreenConfig,
  input: BuildInput,
  parsed: ReadonlyMap<string, readonly HtmlElement[]>,
): Readonly<{ entry: ScreenEntry; errors: readonly string[] }> => {
  const { screenId } = screen;
  const errors: string[] = [];
  const roots = input.screens.flatMap(({ root }) => (root === undefined ? [] : [root]));
  const topLevel = input.topLevel
    .filter((element) => element.screenId === screenId)
    .map((element) => element.name);
  const unbuilt = input.unbuilt.filter((element) => element.screenId === screenId);
  const all: HtmlElement[] = [];
  const pages = screen.pages.map((page) => {
    const elements = parsed.get(page);
    if (elements === undefined) {
      errors.push(`${DIST_DIR}${page} が無い`);
      return [];
    }
    all.push(...elements);
    const inScope = elements.flatMap((element) => scoped(element, screen.root, roots));
    const read = inScope.map(readElement);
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
    if (isInHtml(element, all)) {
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
  if (result.ok) {
    process.stdout.write(`${JSON.stringify(result.map, undefined, 2)}\n`);
    return;
  }
  process.stderr.write(`${result.errors.join("\n")}\n`);
  process.exitCode = 1;
};

const invoked = process.argv[1];
if (invoked !== undefined && resolve(invoked) === fileURLToPath(import.meta.url)) main();
