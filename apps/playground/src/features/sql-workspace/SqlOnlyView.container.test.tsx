import { ToastProvider } from "@fukuemon/ui";
// @vitest-environment jsdom
import type { SqlResponse } from "@fukuemon/sql-runtime";
import type { WorkerSqlDatabase } from "@fukuemon/sql-runtime/worker";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { postgresqlSample } from "../../domain/samples/samples";
import { createSqlSession, type SqlSession } from "./session.adapter";
import { SqlOnlyView } from "./SqlOnlyView.container";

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

const createSession = (database: () => WorkerSqlDatabase = fakeDatabase): SqlSession => ({
  ...createSqlSession(project, database, undefined, { register: () => () => undefined }),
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

const mount = async (session: SqlSession, sample?: typeof postgresqlSample) => {
  await act(async () => {
    root.render(
      <ToastProvider>
        <SqlOnlyView
          embedded={false}
          nodeDatabase={false}
          projectName="SQL"
          sample={sample}
          session={session}
        />
      </ToastProvider>,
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
    expect(session.query.getSnapshot()).toBe("select 1;\nSELECT * FROM todos LIMIT 100;");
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
    await act(async () => byTestId("playground-code-reset-dialog-submit")?.click());
    expect(selectedTab()).toBe("入力");
    expect(document.activeElement?.getAttribute("data-testid")).toBe("playground-code-sql-run");
  });
});

describe("SqlOnlyView のサンプル切り替え確認", () => {
  const emptyResult = {
    fields: [],
    fieldTypes: [],
    rows: [],
    affectedRows: 0,
    totalRows: 0,
    truncated: false,
  };

  const stubDialog = () => {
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
  };

  const selectHonoSample = async () => {
    await act(async () => {
      document.querySelector<HTMLElement>('[data-testid="playground-code-sample-menu"]')?.click();
    });
    await act(async () => {
      document
        .querySelector<HTMLElement>('[data-testid="playground-code-sample-item-hono"]')
        ?.click();
    });
  };

  const switchDialog = () =>
    document.querySelector<HTMLDialogElement>(
      '[data-testid="playground-code-sample-switch-dialog"]',
    );

  it("SQL を実行している間に別サンプルを選ぶと、即座に確認ダイアログを出す", async () => {
    stubDialog();
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    let finishQuery: ((value: SqlResponse) => void) | undefined;
    const session = createSession(() => ({
      ...fakeDatabase(),
      run: async (sql) => {
        if (sql.includes("pg_current_snapshot")) {
          return { results: [{ ...emptyResult, rows: [["10", false]] }], ms: 0 };
        }
        return new Promise<SqlResponse>((resolve) => {
          finishQuery = resolve;
        });
      },
    }));
    await mount(session, postgresqlSample);

    let execution: Promise<SqlResponse> | undefined;
    await act(async () => {
      execution = session.execute("SELECT 1;");
      await Promise.resolve();
    });
    expect(session.running.getSnapshot()).toBe(true);

    await selectHonoSample();
    expect(switchDialog()?.hasAttribute("open")).toBe(true);
    expect(assign).not.toHaveBeenCalled();

    await act(async () => {
      finishQuery?.(response);
      await execution;
    });
  });

  it("トランザクションが開いている間は確認ダイアログを出し、書き込みなしの COMMIT 後には確認ダイアログを出さない", async () => {
    stubDialog();
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    const session = createSession(() => ({
      ...fakeDatabase(),
      run: async (sql) => {
        if (sql.includes("pg_current_snapshot")) {
          return { results: [{ ...emptyResult, rows: [["10", false]] }], ms: 0 };
        }
        if (/^begin\b/i.test(sql.trim())) {
          return { ...response, inTransaction: true };
        }
        return response;
      },
    }));
    await mount(session, postgresqlSample);

    await act(async () => {
      await session.execute("BEGIN;");
    });
    expect(session.inTransaction.getSnapshot()).toBe(true);

    await selectHonoSample();
    expect(switchDialog()?.hasAttribute("open")).toBe(true);
    expect(assign).not.toHaveBeenCalled();

    await act(async () => {
      document
        .querySelector<HTMLElement>('[data-testid="playground-code-sample-switch-dialog-cancel"]')
        ?.click();
    });
    expect(switchDialog()?.hasAttribute("open")).toBe(false);

    await act(async () => {
      await session.execute("COMMIT;");
    });
    expect(session.inTransaction.getSnapshot()).toBe(false);
    expect(session.databaseWritten.getSnapshot()).toBe(false);

    await selectHonoSample();
    expect(switchDialog()?.hasAttribute("open") ?? false).toBe(false);
    expect(assign).toHaveBeenCalledWith("/code/?runtimes=node&sample=hono");
  });
});
