import { describe, expect, it } from "vitest";

import { buildScreenMap, readTableNames, type BuildInput, type ScreenConfig } from "./screen-map";

const screen = (screenId: string, pages: string[], root?: string): ScreenConfig => ({
  screenId,
  markdown: `docs/screens/${screenId}.md`,
  pages,
  ...(root === undefined ? {} : { roots: [root] }),
  source: { route: `${screenId}.astro` },
});

const input = (html: Record<string, string>, rest: Partial<BuildInput> = {}): BuildInput => ({
  screens: [screen("s", Object.keys(html))],
  pages: new Map(Object.entries(html)),
  tableNames: new Map([["s", []]]),
  unbuilt: [],
  topLevel: [],
  ...rest,
});

const elementsOf = (value: BuildInput, screenId = "s") => {
  const result = buildScreenMap(value);
  if (!result.ok) throw new Error(result.errors.join("\n"));
  return result.map.screens[screenId]?.elements;
};

const errorsOf = (value: BuildInput) => {
  const result = buildScreenMap(value);
  return result.ok ? [] : result.errors;
};

const unbuilt = (name: string, rest: { testid?: string; after?: string } = {}) => ({
  screenId: "s",
  name,
  kind: "操作" as const,
  reason: "unimplemented" as const,
  note: "未実装",
  ...rest,
});

describe("buildScreenMap の読み方", () => {
  const html = `<header data-element="ヘッダー"><a data-element="ロゴ" data-kind="操作" data-testid="logo">x</a></header>
    <main><section data-element="節" data-testid="s-section"><div data-element="帯">
      <button data-element="ボタン" data-kind="操作" data-testid="s-b-1" data-repeat="s-b-{id}"></button>
      <button data-element="ボタン" data-kind="操作" data-testid="s-b-2" data-repeat="s-b-{id}"></button>
    </div></section></main>`;

  it("ルート要素のある画面は配下だけを読み、ほかの画面はルート要素の配下を除く", () => {
    const value = input(
      { p: html },
      {
        screens: [screen("layout", ["p"], "ヘッダー"), screen("s", ["p"])],
        tableNames: new Map([
          ["layout", []],
          ["s", []],
        ]),
      },
    );
    expect(elementsOf(value, "layout")).toStrictEqual([
      { name: "ヘッダー", kind: "表示" },
      { name: "ロゴ", kind: "操作", testid: "logo", parent: "ヘッダー" },
    ]);
    expect(elementsOf(value)?.map((element) => element.name)).toStrictEqual(["節", "帯", "ボタン"]);
  });

  it("種別、要素 ID、2 段の親を決め、繰り返す要素を 1 つにする", () => {
    expect(elementsOf(input({ p: html }))?.slice(-2)).toStrictEqual([
      { name: "帯", kind: "表示", parent: "節" },
      { name: "ボタン", kind: "操作", testid: "s-b-{id}", parent: "節" },
    ]);
  });

  it("別の目印の中にあるルート要素は、その外側の目印を親にしない", () => {
    const value = input(
      {
        p: '<div data-element="外"><div data-element="箱"><i data-element="中身"></i></div></div>',
      },
      { screens: [screen("s", ["p"], "箱")] },
    );
    expect(elementsOf(value)).toStrictEqual([
      { name: "箱", kind: "表示" },
      { name: "中身", kind: "表示", parent: "箱" },
    ]);
  });

  it("例外の要素には親を持たせない", () => {
    const value = input(
      { p: html },
      { topLevel: [{ screenId: "s", name: "帯", reason: "はみ出る" }] },
    );
    expect(elementsOf(value)?.find((element) => element.name === "帯")).toStrictEqual({
      name: "帯",
      kind: "表示",
    });
  });

  it("後のページにだけある要素を直前の要素の後ろに置き、一覧の要素を差し込む", () => {
    const value = input(
      {
        p: '<i data-element="a"></i><i data-element="c"></i>',
        q: '<i data-element="a"></i><i data-element="b"></i>',
      },
      { unbuilt: [unbuilt("x", { after: "b" }), unbuilt("y")] },
    );
    expect(elementsOf(value)?.map((element) => element.name)).toStrictEqual([
      "y",
      "a",
      "b",
      "x",
      "c",
    ]);
  });
});

describe("buildScreenMap の誤り", () => {
  it.each([
    [
      "表の名前の目印が無い",
      input({ p: "" }, { tableNames: new Map([["s", ["見出し"]]]) }),
      "s: 構成要素「見出し」の目印がビルドした HTML に無い。コードの data-element を戻す。意図して消したなら、docs/screens/s.md の表の行を消す",
    ],
    [
      "一覧の要素が data-element で出ている",
      input({ p: '<i data-element="x"></i>' }, { unbuilt: [unbuilt("x")] }),
      "s: 一覧の「x」がビルドした HTML に出ている。apps/web/e2e/screens/unbuilt-elements.ts から消す",
    ],
    [
      "一覧の要素が要素 ID の形で出ている",
      input(
        { p: '<i data-testid="s-pane-a"></i>' },
        { unbuilt: [unbuilt("x", { testid: "s-pane-{p}" })] },
      ),
      "s: 一覧の「x」がビルドした HTML に出ている。apps/web/e2e/screens/unbuilt-elements.ts から消す",
    ],
    [
      "data-repeat の無い名前が重なる",
      input({ p: '<i data-element="x"></i><i data-element="x"></i>' }),
      "s: 「x」が 2 件ある。繰り返す要素には data-repeat を付ける",
    ],
    [
      "data-testid が data-repeat に合わない",
      input({ p: '<i data-element="x" data-testid="s-" data-repeat="s-{id}"></i>' }),
      "s: 「x」の data-testid「s-」が data-repeat「s-{id}」に合わない",
    ],
    [
      "場所によって種別が違う",
      input({
        p: '<i data-element="x" data-testid="a"></i>',
        q: '<i data-element="x" data-kind="操作" data-testid="a"></i>',
      }),
      "s: 「x」の 種別 が場所によって違う（表示、操作）",
    ],
    [
      "場所によって要素 ID が違う",
      input({ p: '<i data-element="x" data-testid="a"></i>', q: '<i data-element="x"></i>' }),
      "s: 「x」の 要素 ID が場所によって違う（a、なし）",
    ],
    [
      "場所によって親が違う",
      input({
        p: '<i data-element="o"><i data-element="x"></i></i>',
        q: '<i data-element="o"></i><i data-element="x"></i>',
      }),
      "s: 「x」の 親 が場所によって違う（o、なし）",
    ],
    [
      "data-kind が使えない",
      input({ p: '<i data-element="x" data-kind="押す"></i>' }),
      "s: 「x」の data-kind「押す」は使えない",
    ],
    [
      "data-repeat があるのに data-testid が無い",
      input({ p: '<i data-element="x" data-repeat="s-{id}"></i>' }),
      "s: 「x」に data-repeat があるのに data-testid が無い",
    ],
    [
      "操作の要素に data-testid が無い",
      input({ p: '<i data-element="x" data-kind="操作"></i>' }),
      "s: 「x」の種別は「操作」なのに data-testid が無い",
    ],
    [
      "入力の要素に data-testid が無い",
      input({ p: '<i data-element="x" data-kind="入力"></i>' }),
      "s: 「x」の種別は「入力」なのに data-testid が無い",
    ],
    ["ページが無い", input({}, { screens: [screen("s", ["p"])] }), "s: apps/web/dist/p が無い"],
    [
      "画面仕様書が無い",
      input({ p: "" }, { tableNames: new Map() }),
      "s: docs/screens/s.md が無い",
    ],
    [
      "一覧の after が無い",
      input({ p: "" }, { unbuilt: [unbuilt("x", { after: "z" })] }),
      "s: 一覧の after「z」が構成要素に無い",
    ],
    [
      "例外の名前が無い",
      input({ p: "" }, { topLevel: [{ screenId: "s", name: "z", reason: "はみ出る" }] }),
      "s: 例外「z」が構成要素に無い",
    ],
  ])("%s と失敗する", (_, value, message) => {
    expect(errorsOf(value)).toStrictEqual([message]);
  });
});

describe("readTableNames", () => {
  it.each([
    ["3 列", "| 構成要素 | 種別 | 要素 ID |\n| --- | --- | --- |\n| 見出し | 表示 | `a` |"],
    [
      "4 列",
      "| 番号 | 構成要素 | 種別 | 要素 ID |\n| --- | --- | --- | --- |\n| 1 | 見出し | 表示 | `a` |",
    ],
  ])("%s の表の構成要素の列を読む", (_, table) => {
    expect(readTableNames(`## 構成要素\n\n${table}\n\n## 構成要素の詳細\n| x |`)).toStrictEqual([
      "見出し",
    ]);
  });
});
