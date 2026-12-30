import { ToastProvider } from "@fukuemon/ui";
// @vitest-environment jsdom
import type { DatabaseStatus, SqlResponse, Store } from "@fukuemon/sql-runtime";
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SqlConsole } from "./SqlConsole";

// React の act を、テストの外の環境で使えるようにする
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const ready: DatabaseStatus = { kind: "ready" };
const status: Store<DatabaseStatus> = {
  subscribe: () => () => undefined,
  getSnapshot: () => ready,
};

const succeeded: SqlResponse = {
  results: [
    {
      fields: ["answer"],
      fieldTypes: [23],
      rows: [[42]],
      affectedRows: 1,
      totalRows: 1,
      truncated: false,
    },
  ],
  ms: 1,
};

/** 幅と高さの media query のうち、渡したものだけに当てはまる画面にする。 */
const matchOnly = (matching: readonly string[]) => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: matching.some((part) => query.includes(part)),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
};
const NARROW = "max-width";
const SHORT = "max-height";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 0;
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const render = (props: Partial<ComponentProps<typeof SqlConsole>> = {}) =>
  act(() =>
    root.render(
      <ToastProvider>
        <SqlConsole
          fileName="query.sql"
          onChange={() => undefined}
          onRun={async () => succeeded}
          running={false}
          status={status}
          value="select 42 as answer"
          {...props}
        />
      </ToastProvider>,
    ),
  );

const tabs = () =>
  [...(tabList()?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])].map((tab) => ({
    label: tab.textContent,
    selected: tab.getAttribute("aria-selected") === "true",
  }));
const tabList = () =>
  container.querySelector<HTMLElement>('[data-testid="playground-code-sql-tabs"]');
const panel = (label: string) => {
  const tab = [...(tabList()?.querySelectorAll('[role="tab"]') ?? [])].find(
    (element) => element.textContent === label,
  );
  return container.querySelector<HTMLElement>(
    `#${CSS.escape(tab?.getAttribute("aria-controls") ?? "")}`,
  );
};
const runButton = () =>
  container.querySelector<HTMLButtonElement>('[data-testid="playground-code-sql-run"]');

describe("SqlConsole の狭い配置のタブ", () => {
  it("幅の狭い画面では、「エディタ」と「結果」のタブを下に並べ、「エディタ」に SQL の入力欄と実行のボタンを置く", () => {
    matchOnly([NARROW]);
    render();
    expect(tabs()).toStrictEqual([
      { label: "エディタ", selected: true },
      { label: "結果", selected: false },
    ]);
    expect(tabList()?.getAttribute("aria-orientation")).toBe("horizontal");
    expect(panel("エディタ")?.hidden).toBe(false);
    expect(panel("エディタ")?.contains(runButton())).toBe(true);
    expect(
      panel("エディタ")?.querySelector('[data-testid="playground-code-sql-query"]'),
    ).not.toBeNull();
    expect(
      panel("結果")?.querySelector('[data-testid="playground-code-sql-result"]'),
    ).not.toBeNull();
  });

  it("実行すると「結果」のタブに移り、結果の表を出して、フォーカスを「結果」のタブへ移す", async () => {
    matchOnly([NARROW]);
    render();
    runButton()?.focus();
    await act(async () => runButton()?.click());
    expect(tabs()).toStrictEqual([
      { label: "エディタ", selected: false },
      { label: "結果", selected: true },
    ]);
    expect(panel("結果")?.textContent).toContain("42");
    expect(document.activeElement?.textContent).toBe("結果");
  });

  it("SQL が失敗しても「結果」のタブに移り、失敗の知らせを出す", async () => {
    matchOnly([NARROW]);
    render({
      onRun: async () => ({ error: { message: 'relation "missing" does not exist' }, ms: 1 }),
    });
    await act(async () => runButton()?.click());
    expect(tabs().find((tab) => tab.selected)?.label).toBe("結果");
    expect(panel("結果")?.textContent).toContain('relation "missing" does not exist');
  });

  it("呼ぶ側がタブを渡すと、「エディタ」「結果」の後に並べ、選んだタブを呼ぶ側に知らせる", async () => {
    matchOnly([NARROW]);
    const onSelect = vi.fn();
    render({
      panes: {
        selected: "tables",
        onSelect,
        extra: [
          { id: "tables", label: "テーブル", icon: null, content: <p>一覧</p> },
          { id: "er", label: "ER 図", icon: null, content: null },
        ],
      },
    });
    expect(tabs()).toStrictEqual([
      { label: "エディタ", selected: false },
      { label: "結果", selected: false },
      { label: "テーブル", selected: true },
      { label: "ER 図", selected: false },
    ]);
    expect(panel("テーブル")?.textContent).toBe("一覧");
    await act(async () => runButton()?.click());
    expect(onSelect).toHaveBeenLastCalledWith("result");
  });

  it("記事に埋め込んだ幅の狭い画面では、タブを上に置く", () => {
    matchOnly([NARROW]);
    render({ embedded: true });
    const root = tabList()?.closest('[class*="placeTop"], [class*="placeBottom"]');
    expect(root?.className).toContain("placeTop");
    expect(root?.className).not.toContain("placeBottom");
  });

  it("高さの低い画面では、埋め込んでもタブを左に縦に並べる", () => {
    matchOnly([NARROW, SHORT]);
    render({ embedded: true });
    expect(tabList()?.getAttribute("aria-orientation")).toBe("vertical");
  });

  it("幅の広い画面では、タブを出さずに入力欄、実行の行、結果を縦に並べる", () => {
    matchOnly([]);
    render();
    expect(tabList()).toBeNull();
    expect(runButton()).not.toBeNull();
  });
});
