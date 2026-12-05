// @vitest-environment jsdom
import type { SqlResponse } from "@fukuemon/sql-runtime";
import type { WorkerSqlDatabase } from "@fukuemon/sql-runtime/worker";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { createSqlSession, type SqlSession } from "./session";
import { SqlOnlyView } from "./SqlOnlyView";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const response: SqlResponse = { results: [], ms: 1 };

const project = {
  tool: "sql",
  version: "v1",
  files: { "query.sql": "select 1;" },
  open: "query.sql",
} as const;

const ready = { kind: "ready" } as const;
const idle = { kind: "idle" } as const;

const fakeDatabase = (): WorkerSqlDatabase => ({
  status: { subscribe: () => () => {}, getSnapshot: () => ready },
  phase: { subscribe: () => () => {}, getSnapshot: () => idle },
  load: async () => {},
  run: async () => response,
  exchange: async () => ({ message: new Uint8Array() }),
  close: () => undefined,
  clear: async () => undefined,
});

const createSession = (): SqlSession => ({
  ...createSqlSession(project, fakeDatabase, undefined, { register: () => () => undefined }),
  readSchema: async () => ({
    schema: {
      tables: [{ name: "todos", identifier: "todos", oid: "1", columns: [], foreignKeys: [] }],
    },
  }),
});

/** 幅の狭い画面か広い画面かを切り替えられる matchMedia。切り替えると、購読した関数を呼ぶ。 */
const layout = { narrow: true, listeners: new Set<(event: Event) => void>() };
const resize = (narrow: boolean) =>
  act(() => {
    layout.narrow = narrow;
    for (const listener of layout.listeners) listener(new Event("change"));
  });

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  layout.narrow = true;
  layout.listeners.clear();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query.includes("max-width") && layout.narrow;
    },
    addEventListener: (_: string, listener: (event: Event) => void) =>
      layout.listeners.add(listener),
    removeEventListener: (_: string, listener: (event: Event) => void) =>
      layout.listeners.delete(listener),
  }));
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 0;
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const mount = async (session: SqlSession) => {
  await act(async () => {
    root.render(
      <SqlOnlyView embedded={false} nodeDatabase={false} projectName="SQL" session={session} />,
    );
  });
};

const tabList = () =>
  container.querySelector<HTMLElement>('[data-testid="playground-code-sql-tabs"]');
const tab = (label: string) =>
  [...(tabList()?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])].find(
    (element) => element.textContent === label,
  );
const selectedTab = () =>
  tabList()?.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
const byTestId = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`);

describe("SqlOnlyView の狭い配置", () => {
  it("下のタブに「入力」「結果」「テーブル」「ER 図」を並べ、「SQL の切り替え」を出さない", async () => {
    await mount(createSession());
    expect(
      [...(tabList()?.querySelectorAll('[role="tab"]') ?? [])].map(
        (element) => element.textContent,
      ),
    ).toStrictEqual(["入力", "結果", "テーブル", "ER 図"]);
    expect(selectedTab()).toBe("入力");
    expect(byTestId("playground-code-sql-switch")).toBeNull();
  });

  it("「テーブル」を選んだときだけテーブルの一覧を描き、テーブルの名前を押すと「入力」に移って文を足し、入力欄にフォーカスを移す", async () => {
    const session = createSession();
    await mount(session);
    expect(byTestId("playground-code-tables")).toBeNull();
    await act(async () => tab("テーブル")?.click());
    const name = byTestId("playground-code-table-name-todos");
    await act(async () => name?.click());
    expect(selectedTab()).toBe("入力");
    expect(session.query.getSnapshot()).toBe("select 1;\nSELECT * FROM todos LIMIT 100");
    expect(document.activeElement?.classList.contains("cm-content")).toBe(true);
  });

  it("「ER 図」を選んだときだけ ER 図を描く", async () => {
    await mount(createSession());
    expect(byTestId("playground-code-er")).toBeNull();
    await act(async () => tab("ER 図")?.click());
    expect(byTestId("playground-code-er")).not.toBeNull();
  });

  it("選んだタブは、幅の広い配置に替わって戻っても残る", async () => {
    await mount(createSession());
    await act(async () => tab("結果")?.click());
    resize(false);
    expect(tabList()).toBeNull();
    resize(true);
    expect(selectedTab()).toBe("結果");
  });

  it("初期の状態に戻したら「入力」に移る", async () => {
    const session = createSession();
    await mount(session);
    await act(async () => tab("結果")?.click());
    await act(async () => session.reset());
    expect(selectedTab()).toBe("入力");
  });

  it("「…」のメニューの「初期の状態に戻す」から確認して戻すと、「入力」に移り、「SQL を実行」にフォーカスを移す", async () => {
    // constraint: jsdom は <dialog> の showModal と close を持たないので、open の属性だけを替える
    Object.assign(HTMLDialogElement.prototype, {
      showModal(this: HTMLDialogElement) {
        this.setAttribute("open", "");
      },
      close(this: HTMLDialogElement) {
        this.removeAttribute("open");
      },
    });
    onTestFinished(() => {
      Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
      Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
    });
    const session = createSession();
    await mount(session);
    await act(async () => byTestId("playground-code-sql-run")?.click());
    expect(selectedTab()).toBe("結果");
    await act(async () => byTestId("playground-code-menu")?.click());
    await act(async () => byTestId("playground-code-menu-reset")?.click());
    await act(async () => byTestId("playground-code-reset-confirm")?.click());
    expect(selectedTab()).toBe("入力");
    expect(document.activeElement?.getAttribute("data-testid")).toBe("playground-code-sql-run");
  });
});
