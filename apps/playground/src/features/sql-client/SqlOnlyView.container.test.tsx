import type { DatabaseStatus } from "@fukuemon/sql-runtime";
import { type NoticeItem, ToastProvider, ToastViewport, useNoticeCenter } from "@fukuemon/ui";
// @vitest-environment jsdom
import type { SqlResponse } from "@fukuemon/sql-runtime";
import type { WorkerSqlDatabase } from "@fukuemon/sql-runtime/worker";
import { act, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { postgresqlSample } from "../../domain/samples/samples";
import { articleLink } from "../../infrastructure/article-link/article-connection";
import { createStore } from "../../shared/store/store";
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
  claim: async () => undefined,
  claimed: () => true,
  takeOver: async () => true,
  onClaim: () => undefined,
  probe: async () => undefined,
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
const layout = { narrow: true, short: false, listeners: new Set<(event: Event) => void>() };
const resize = (narrow: boolean) =>
  act(() => {
    layout.narrow = narrow;
    for (const listener of layout.listeners) listener(new Event("change"));
  });

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  layout.narrow = true;
  layout.short = false;
  layout.listeners.clear();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query.includes("max-height")
        ? layout.short
        : query.includes("max-width") && layout.narrow;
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
  // constraint: jsdom には checkVisibility が無いので、hidden の祖先の有無で代える
  Object.defineProperty(HTMLElement.prototype, "checkVisibility", {
    configurable: true,
    value(this: HTMLElement) {
      return this.isConnected && this.closest("[hidden]") === null;
    },
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  Reflect.deleteProperty(HTMLElement.prototype, "checkVisibility");
  vi.unstubAllGlobals();
});

const mount = async (session: SqlSession, sample?: typeof postgresqlSample, embedded = false) => {
  await act(async () => {
    root.render(
      <ToastProvider>
        <SqlOnlyView
          embedded={embedded}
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

describe("SqlOnlyView の保存", () => {
  it.each([
    ["単独の画面の狭い配置では、「保存」を出し、状態の行を出さない", true, false, true, false],
    ["単独の画面の広い配置では、「保存」と保存の状態を出す", false, false, true, true],
    ["記事の枠の狭い配置では、「保存」も保存の状態も出さない", true, true, false, false],
    ["記事の枠の広い配置では、「保存」も保存の状態も出さない", false, true, false, false],
  ])("%s", async (_, narrow, embedded, save, line) => {
    layout.narrow = narrow;
    await mount(createSession(), undefined, embedded);
    const status = byTestId("playground-code-save-status");
    expect({
      save: byTestId("playground-code-save") !== null,
      status: status !== null,
    }).toStrictEqual({ save, status: line });
    if (status) expect(status.closest('[data-element="ステータスバー"]')).not.toBeNull();
  });
});

describe("SqlOnlyView の実行する前の案内", () => {
  it.each([
    ["単独の画面は、ヘッダの「実行」", false, "実行"],
    ["記事と接続しない枠は、実行の行の「SQL を実行」", true, "SQL を実行"],
  ])("%sを指す", async (_, embedded, name) => {
    layout.narrow = false;
    await mount(createSession(), undefined, embedded);
    expect(container.textContent).toContain(`「${name}」を押すと、ここに結果が出ます。`);
  });
});

describe("SqlOnlyView の狭い配置", () => {
  it("下のタブに「エディタ」「結果」「テーブル」「ER 図」を並べ、「SQL の切り替え」を出さない", async () => {
    await mount(createSession());
    expect(
      [...(tabList()?.querySelectorAll('[role="tab"]') ?? [])].map(
        (element) => element.textContent,
      ),
    ).toStrictEqual(["エディタ", "結果", "テーブル", "ER 図"]);
    expect(selectedTab()).toBe("エディタ");
    expect(byTestId("playground-code-sql-switch")).toBeNull();
  });

  it.each([
    ["狭い", true],
    ["広い", false],
  ])("%s配置で開いた直後は、入力欄にフォーカスを置かない", async (_, narrow) => {
    layout.narrow = narrow;
    await mount(createSession());
    expect(container.querySelector(".cm-content")).not.toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it("「テーブル」を選んだときだけテーブルの一覧を描き、テーブルの名前を押すと「エディタ」に移って文を足し、入力欄にフォーカスを移す", async () => {
    const session = createSession();
    await mount(session);
    expect(byTestId("playground-code-tables")).toBeNull();
    await act(async () => tab("テーブル")?.click());
    const name = byTestId("playground-code-table-name-todos");
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
      frames.push(callback),
    );
    await act(async () => name?.click());
    act(() => frames.forEach((callback) => callback(0)));
    expect(selectedTab()).toBe("エディタ");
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

  it("初期の状態に戻したら「エディタ」に移る", async () => {
    const session = createSession();
    await mount(session);
    await act(async () => tab("結果")?.click());
    await act(async () => session.reset());
    expect(selectedTab()).toBe("エディタ");
  });

  it("「…」のメニューの「初期の状態に戻す」から確認して戻すと、「エディタ」に移り、「実行」にフォーカスを移す", async () => {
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
    await act(async () => byTestId("playground-code-run")?.click());
    expect(selectedTab()).toBe("結果");
    await act(async () => byTestId("playground-code-menu")?.click());
    await act(async () => byTestId("playground-code-menu-reset")?.click());
    await act(async () => byTestId("playground-code-reset-dialog-submit")?.click());
    expect(selectedTab()).toBe("エディタ");
    expect(document.activeElement?.getAttribute("data-testid")).toBe("playground-code-run");
  });
});

describe("SqlOnlyView の広い配置", () => {
  const rows = Array.from({ length: 150 }, (_, index) => [index + 1]);
  const manyRows: SqlResponse = {
    results: [
      {
        fields: ["id"],
        fieldTypes: [23],
        rows,
        affectedRows: 0,
        totalRows: rows.length,
        truncated: false,
      },
    ],
    ms: 1,
  };
  const manyRowsSession = () =>
    createSession(() => ({ ...fakeDatabase(), run: async () => manyRows }));

  const panelTab = (label: string) =>
    [
      ...container.querySelectorAll<HTMLButtonElement>(
        '[data-testid="playground-code-panel-tabs"] [role="tab"]',
      ),
    ].find((element) => element.textContent === label);
  const selectedPanelTab = () =>
    container.querySelector(
      '[data-testid="playground-code-panel-tabs"] [role="tab"][aria-selected="true"]',
    )?.textContent;
  const resultText = () => byTestId("playground-code-sql-result")?.textContent;

  beforeEach(() => {
    layout.narrow = false;
  });

  it("「ER 図」を開いて「結果」に戻っても、入力欄の SQL、結果の表、ページの位置が残る", async () => {
    await mount(manyRowsSession());
    await act(async () => byTestId("playground-code-run")?.click());
    const next = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "次のページ",
    );
    await act(async () => next?.click());
    expect(resultText()).toContain("2 / 2");

    await act(async () => panelTab("ER 図")?.click());
    expect(byTestId("playground-code-er")).not.toBeNull();
    await act(async () => panelTab("結果")?.click());

    expect(byTestId("playground-code-er")).toBeNull();
    expect(resultText()).toContain("2 / 2");
    expect(byTestId("playground-code-sql-query")?.textContent).toContain("select 1;");
  });

  it("「ER 図」を開いたまま実行すると、「結果」に移る", async () => {
    await mount(manyRowsSession());
    await act(async () => panelTab("ER 図")?.click());
    await act(async () => byTestId("playground-code-run")?.click());
    expect(selectedPanelTab()).toBe("結果");
    expect(resultText()).toContain("1 / 2");
  });

  it("実行に成功した後も、矢印のキーで移った先のタブがフォーカスを持つ", async () => {
    await mount(manyRowsSession());
    await act(async () => byTestId("playground-code-run")?.click());
    const press = (key: string) =>
      act(async () => {
        document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      });
    act(() => panelTab("結果")?.focus());

    await press("ArrowRight");
    expect(selectedPanelTab()).toBe("ER 図");
    expect(document.activeElement).toBe(panelTab("ER 図"));
    await press("ArrowLeft");
    expect(selectedPanelTab()).toBe("結果");
    expect(document.activeElement).toBe(panelTab("結果"));
  });

  it("テーブルの名前を押すと、SELECT 文をエディタに足す", async () => {
    const session = createSession();
    await mount(session);
    await act(async () => byTestId("playground-code-table-name-todos")?.click());
    expect(session.query.getSnapshot()).toBe("select 1;\nSELECT * FROM todos LIMIT 100;");
  });
});

describe("SqlOnlyView のサンプル切り替え確認", () => {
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
      run: async () =>
        new Promise<SqlResponse>((resolve) => {
          finishQuery = resolve;
        }),
    }));
    await mount(session, postgresqlSample);

    let execution: Promise<SqlResponse | undefined> | undefined;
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
      claim: async () => undefined,
      claimed: () => true,
      takeOver: async () => true,
      onClaim: () => undefined,
      probe: async () => ["10", "f"],
      run: async (sql) => {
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

describe("SqlOnlyView の通知", () => {
  const latest: { items: readonly NoticeItem[] } = { items: [] };
  function Probe() {
    const center = useNoticeCenter();
    useLayoutEffect(() => {
      latest.items = center?.items ?? [];
    });
    return null;
  }
  const open = async (session: SqlSession, { nodeDatabase = false, embedded = false } = {}) => {
    latest.items = [];
    await act(async () => {
      root.render(
        <ToastProvider>
          <Probe />
          <SqlOnlyView
            embedded={embedded}
            nodeDatabase={nodeDatabase}
            projectName="SQL"
            session={session}
          />
          <ToastViewport testIds={{ toast: "toast" }} />
        </ToastProvider>,
      );
    });
  };
  const notices = () =>
    latest.items.map(({ kind, label, title, message }) => ({ kind, label, title, message }));
  /** 読み上げの領域で text を読んでいる要素の役割。 */
  const spokenRoles = (text: string) =>
    [...document.querySelectorAll('[role="alert"] > span, output > span')]
      .filter((element) => element.textContent === text)
      .map((element) => element.parentElement?.getAttribute("role") ?? "status");
  const toast = () => document.querySelector('[data-testid="toast"]');

  it.each([
    [
      false,
      "COMMIT を実行するまで、変更は確定しません。この教材の DB は保存しないため、ページを閉じると全ての変更が消えます。",
    ],
    [
      true,
      "COMMIT を実行するまで、変更は確定しません。ページを閉じると、確定していない変更は消えます。",
    ],
  ])(
    "DB を保存する=%s の教材は、トランザクションが開いている間だけ通知する",
    async (nodeDatabase, message) => {
      const inTransaction = createStore(false);
      await open({ ...createSession(), inTransaction }, { nodeDatabase });
      await act(async () => inTransaction.set(true));
      expect(notices()).toStrictEqual([
        {
          kind: "info",
          label: "トランザクション中",
          title: "トランザクションが開いたままです",
          message,
        },
      ]);
      expect(spokenRoles(`お知らせ: トランザクションが開いたままです ${message}`)).toStrictEqual([
        "status",
      ]);
      expect(toast()).toBeNull();
      await act(async () => inTransaction.set(false));
      expect(notices()).toStrictEqual([]);
    },
  );

  it.each([
    [false, "もう一度実行すると、DB を初期の状態から作り直します。"],
    [true, "もう一度実行すると、DB を開き直します。"],
  ])(
    "DB を保存する=%s の教材で DB が停止すると、状態の行と結果の中に出す",
    async (nodeDatabase, message) => {
      const stopped = { kind: "stopped", reason: "異常終了" } as const;
      await open({ ...createSession(), status: createStore(stopped) }, { nodeDatabase });
      expect(notices()).toStrictEqual([
        { kind: "danger", label: "DB が停止しました", title: "DB が停止しました", message },
      ]);
      expect(spokenRoles(`失敗: DB が停止しました ${message}`)).toStrictEqual(["alert"]);
      expect(toast()).toBeNull();
      await act(async () => tab("結果")?.click());
      const result = byTestId("playground-code-sql-result");
      expect(result?.textContent).toContain("DB が停止しました");
      expect(result?.textContent).toContain(message);
      expect(result?.textContent).not.toContain("異常終了");
    },
  );

  it("別のタブが DB を使う間は、お知らせと結果の中に理由を出し、使えるようになるとお知らせを消す", async () => {
    const title = "DB は別のタブで使っています";
    const message =
      "この教材の DB を使えるタブは 1 つだけです。「このタブで使う」を押すと、このタブに切り替えます。別のタブで確定していないトランザクションは取り消されます。";
    const status = createStore<DatabaseStatus>({ kind: "in-use" });
    await open({ ...createSession(), status });
    expect(notices()).toStrictEqual([{ kind: "warning", label: title, title, message }]);
    expect(latest.items[0]?.action?.label).toBe("このタブで使う");
    expect(spokenRoles(`注意: ${title} ${message}`)).toStrictEqual(["status"]);
    expect(toast()).toBeNull();
    await act(async () => tab("結果")?.click());
    expect(byTestId("playground-code-sql-result")?.textContent).toContain(message);
    await act(async () => tab("テーブル")?.click());
    expect(byTestId("playground-code-tables")?.textContent).toContain(
      "DB を別のタブで使っているため、テーブルを読めません。",
    );
    await act(async () => tab("ER 図")?.click());
    expect(byTestId("playground-code-er")?.textContent).toContain(
      "DB を別のタブで使っているため、ER 図を読めません。",
    );

    await act(async () => status.set({ kind: "ready" }));
    expect(notices()).toStrictEqual([]);
    expect(byTestId("playground-code-er")?.textContent).not.toContain("別のタブ");
  });

  it("「このタブで使う」で切り替えると、テーブルを読み直し、入力欄へフォーカスを移す", async () => {
    const status = createStore<DatabaseStatus>({ kind: "in-use" });
    const base = createSession();
    const readSchema = vi.fn(base.readSchema);
    const takeOver = vi.fn(async () => {
      status.set({ kind: "ready" });
      return true;
    });
    layout.narrow = false;
    await open({ ...base, status, readSchema, takeOver });
    const before = readSchema.mock.calls.length;
    await act(async () => byTestId("playground-code-sql-takeover")?.click());
    expect({
      taken: takeOver.mock.calls.length,
      reread: readSchema.mock.calls.length > before,
      focused: document.activeElement?.classList.contains("cm-content"),
      notices: notices(),
    }).toStrictEqual({ taken: 1, reread: true, focused: true, notices: [] });
  });

  it("切り替えられたタブは Toast も出し、応答が無いと題を替える", async () => {
    const status = createStore<DatabaseStatus>({ kind: "switched" });
    await open({ ...createSession(), status, takeOver: async () => false });
    const switched = toast()?.textContent;
    await act(async () => latest.items[0]?.action?.onAction());
    expect(switched).toContain("DB を別のタブに切り替えました");
    expect(notices().map((item) => item.title)).toStrictEqual(["別のタブが応答しません"]);
  });

  it("切り替えで実行中の SQL を止めたタブは、お知らせ、Toast、結果の欄に、変更が残っていないことだけを出す", async () => {
    const added = "実行中の SQL は止めました。その SQL の変更は残っていません。";
    const status = createStore<DatabaseStatus>({ kind: "switched" });
    layout.narrow = false;
    await open({ ...createSession(), status });
    const result = () => byTestId("playground-code-sql-result")?.textContent;
    const before = [notices()[0]?.message, toast()?.textContent, result()].join();
    await act(async () => status.set({ kind: "switched", interrupted: true }));
    expect(before).not.toContain(added);
    expect(notices()[0]?.message).toBe(added);
    expect(toast()?.textContent).toContain(added);
    expect(result()).toContain(added);
    expect([toast()?.textContent, result()].join()).not.toContain("確定した変更は残っています");
  });

  it.each([false, true])(
    "埋め込み=%s で保存に失敗すると通知し、「保存済み」と並べない",
    async (embedded) => {
      await open({ ...createSession(), saveFailed: createStore(true) }, { embedded });
      expect(notices()).toStrictEqual([
        {
          kind: "danger",
          label: "保存できませんでした",
          title: "保存できませんでした",
          message: "「保存」を押して、もう一度試してください。",
        },
      ]);
      expect(
        spokenRoles("失敗: 保存できませんでした 「保存」を押して、もう一度試してください。"),
      ).toStrictEqual(["alert"]);
      expect(toast()?.textContent).toContain("保存できませんでした");
      expect(container.textContent).not.toContain("保存済み");
    },
  );

  it("初期の状態に戻せないと、Toast で知らせる", async () => {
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
    const session = { ...createSession(), reset: () => Promise.reject(new Error("reset")) };
    await act(async () => {
      root.render(
        <ToastProvider>
          <SqlOnlyView embedded nodeDatabase={false} projectName="SQL" session={session} />
          <ToastViewport testIds={{ toast: "toast" }} />
        </ToastProvider>,
      );
    });
    await act(async () => byTestId("playground-code-reset")?.click());
    await act(async () => byTestId("playground-code-reset-dialog-submit")?.click());
    const message =
      "DB または保存した SQL を削除できませんでした。もう一度「初期の状態に戻す」を押してください。";
    expect(document.querySelector('[data-testid="toast"]')?.textContent).toContain(message);
    expect(
      [...document.querySelectorAll('[role="alert"] > span')].map((element) => element.textContent),
    ).toStrictEqual([`失敗: 初期の状態に戻せませんでした ${message}`]);
  });

  it("別のタブが DB を使っていて戻せないと、その理由を Toast で知らせる", async () => {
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
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const status = createStore<DatabaseStatus>({ kind: "in-use" });
    const session: SqlSession = {
      ...createSession(),
      status,
      reset: () => Promise.reject(new Error("in use")),
    };
    await act(async () => {
      root.render(
        <ToastProvider>
          <SqlOnlyView embedded nodeDatabase projectName="SQL" session={session} />
          <ToastViewport testIds={{ toast: "toast" }} />
        </ToastProvider>,
      );
    });
    await act(async () => byTestId("playground-code-reset")?.click());
    await act(async () => byTestId("playground-code-reset-dialog-submit")?.click());
    expect(document.querySelector('[data-testid="toast"]')?.textContent).toContain(
      "この教材の DB を別のタブで使っているため、消せません。DB と保存した SQL は前のままです。「このタブで使う」を押してから、もう一度「初期の状態に戻す」を押してください。",
    );

    await act(async () => status.set({ kind: "ready" }));
    expect(document.querySelector('[data-testid="toast"]')).toBeNull();
  });

  it("失敗、失敗、成功の後に 4 秒たっても、失敗の Toast は戻らない", async () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const saveFailed = createStore(false);
    const results = ["failed", "failed", "saved"] as const;
    let calls = 0;
    await open({
      ...createSession(),
      saveFailed,
      save: async () => {
        const result = results[calls++] ?? "saved";
        saveFailed.set(result === "failed");
        return result;
      },
    });
    const press = () =>
      act(async () => {
        byTestId("playground-code-save")?.click();
        await vi.advanceTimersByTimeAsync(0);
      });
    await press();
    await press();
    await press();
    await act(() => vi.advanceTimersByTimeAsync(4_000));
    expect(toast()).toBeNull();
  });
});

describe("SqlOnlyView（記事との接続）", () => {
  const posted = vi.fn();
  const connect = (controlsPanes: boolean) =>
    act(async () => {
      articleLink.receive({ type: "connect", version: 1, controlsPanes });
    });

  beforeEach(() => {
    posted.mockClear();
    vi.spyOn(window, "postMessage").mockImplementation(posted);
  });

  const mountArticle = async (session: SqlSession) => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <SqlOnlyView
            embedded
            nodeDatabase={false}
            projectId="intro/sql"
            projectName="SQL"
            session={session}
          />
        </ToastProvider>,
      );
    });
  };

  const isState = (message: unknown): message is { pane: unknown; boot: unknown } =>
    typeof message === "object" &&
    message !== null &&
    "type" in message &&
    message.type === "state";
  const state = (): { pane?: unknown; boot?: unknown } =>
    posted.mock.calls
      .map(([message]: unknown[]) => message)
      .filter(isState)
      .at(-1) ?? {};
  const selectedIn = (testId: string) =>
    byTestId(testId)?.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
  const clickIn = (testId: string, label: string) =>
    act(async () => {
      [...(byTestId(testId)?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])]
        .find((element) => element.textContent === label)
        ?.click();
    });

  // constraint: articleLink の接続はファイルの中で残るので、接続の前を見るテストを先に置く
  it("接続して記事がペインを切り替えない間だけ「保存」を出し、押すと 1 回だけ保存する", async () => {
    layout.narrow = false;
    const save = vi.fn(async () => "saved" as const);
    await mountArticle({ ...createSession(), save });
    const shownParts = () => ({
      save: byTestId("playground-code-save") !== null,
      status: byTestId("playground-code-save-status") !== null,
    });
    const before = shownParts();
    await connect(false);
    const connected = shownParts();
    await act(async () => byTestId("playground-code-save")?.click());
    await connect(true);

    expect({ before, connected, controlled: shownParts().save }).toStrictEqual({
      before: { save: false, status: false },
      connected: { save: true, status: true },
      controlled: false,
    });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["ペインを切り替える", true, false],
    ["ペインを切り替えない", false, true],
  ])(
    "記事が%sとき、記事の save と run は 1 回ずつ働き、枠の「保存」と「実行」の有無がそろう",
    async (_, controlsPanes, shown) => {
      layout.narrow = false;
      const save = vi.fn(async () => "saved" as const);
      const execute = vi.fn(async () => response);
      await mountArticle({ ...createSession(), save, execute });
      await connect(controlsPanes);
      await act(async () => articleLink.receive({ type: "save", version: 1 }));
      await act(async () => articleLink.receive({ type: "run", version: 1 }));

      expect({
        save: byTestId("playground-code-save") !== null,
        run: byTestId("playground-code-sql-run") !== null,
        calls: [save.mock.calls.length, execute.mock.calls.length],
      }).toStrictEqual({ save: shown, run: shown, calls: [1, 1] });
    },
  );

  it("記事が枠の帯を求める間は「保存」と「実行」を出して知らせ、取り下げると両方を外す", async () => {
    layout.narrow = true;
    await mountArticle(createSession());
    await connect(true);
    let request = 0;
    const place = (inFrame: boolean) =>
      act(async () => {
        request += 1;
        articleLink.receive({ type: "place-actions", version: 1, inFrame, request });
      });
    const parts = () => ({
      save: byTestId("playground-code-save") !== null,
      run: byTestId("playground-code-run") !== null,
      row: byTestId("playground-code-status-bar") !== null,
    });
    await place(true);
    const placed = parts();
    const told = posted.mock.calls.some(
      ([message]: unknown[]) =>
        typeof message === "object" &&
        message !== null &&
        "type" in message &&
        message.type === "actions-placed",
    );
    await place(false);

    expect({ placed, told, removed: parts() }).toStrictEqual({
      placed: { save: true, run: true, row: false },
      told: true,
      removed: { save: false, run: false, row: false },
    });
  });

  it("帯の「実行」にフォーカスがあるまま記事のバーへ移ると、選んでいるペインへ移す", async () => {
    layout.narrow = true;
    await mountArticle(createSession());
    await connect(true);
    const place = (inFrame: boolean, request: number) =>
      act(async () => {
        articleLink.receive({ type: "place-actions", version: 1, inFrame, request });
      });
    await place(true, 1);
    byTestId("playground-code-run")?.focus();

    await place(false, 2);
    await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));

    expect(document.activeElement?.closest("[data-pane]")?.getAttribute("data-pane")).toBe("input");
  });

  it.each([
    ["PC の記事の枠は、幅が狭く低くても", false, undefined, true],
    ["帯に置くよう求めない記事の枠は", true, undefined, true],
    ["記事のバーに出すと知らせた記事の枠は", true, false, false],
    ["帯に出すよう求めた記事の枠は", true, true, false],
  ])("%s、状態の行の有無が「保存」の置き場に合う", async (_, controlsPanes, inFrame, row) => {
    layout.narrow = true;
    layout.short = true;
    await mountArticle(createSession());
    await connect(controlsPanes);
    if (inFrame !== undefined) {
      await act(async () =>
        articleLink.receive({ type: "place-actions", version: 1, inFrame, request: 1 }),
      );
    }

    expect(byTestId("playground-code-status-bar") !== null).toBe(row);
  });

  it("DB の読み込みの後の boot は idle で、1 回実行した後は ready である", async () => {
    await mountArticle(createSession());
    await connect(false);
    const loaded = state().boot;
    await act(async () => byTestId("playground-code-sql-run")?.click());

    expect({ loaded, ran: state().boot }).toStrictEqual({ loaded: "idle", ran: "ready" });
  });

  it.each(["テーブル", "ER 図"])(
    "上下の配置の下のタブの「%s」は、配置を替えて戻しても残る",
    async (label) => {
      await mountArticle(createSession());
      await connect(false);
      const toastAvoid = () =>
        container
          .querySelector('[role="tablist"][aria-label="SQL の切り替え"]')
          ?.getAttribute("data-toast-avoid");
      const initial = state().pane;
      const avoidInitial = toastAvoid();
      await clickIn("playground-code-sql-switch", label);
      const stacked = state().pane;
      await connect(true);
      const avoidControlled = toastAvoid();
      const controlled = { item: selectedIn("playground-code-sql-switch"), pane: state().pane };
      await connect(false);
      const avoidAgain = toastAvoid();

      expect({
        toastAvoid: [avoidInitial, avoidControlled, avoidAgain],
        initial,
        stacked,
        controlled,
        again: { item: selectedIn("playground-code-sql-switch"), pane: state().pane },
      }).toStrictEqual({
        toastAvoid: ["bottom", null, "bottom"],
        initial: "editor",
        stacked: "preview",
        controlled: { item: label, pane: "preview" },
        again: { item: label, pane: "preview" },
      });
    },
  );

  it.each(["テーブル", "ER 図"])(
    "高さ 500px 未満の枠のタブの「%s」は、配置を替えて戻しても残る",
    async (label) => {
      layout.short = true;
      await mountArticle(createSession());
      await connect(false);
      await clickIn("playground-code-sql-tabs", label);
      await connect(true);
      const controlled = { item: selectedIn("playground-code-sql-switch"), pane: state().pane };
      await connect(false);

      expect({
        controlled,
        again: { item: selectedIn("playground-code-sql-tabs"), pane: state().pane },
      }).toStrictEqual({
        controlled: { item: label, pane: "preview" },
        again: { item: label, pane: "preview" },
      });
    },
  );

  it.each([
    ["記事のバーがペインを切り替える枠は「実行」", true, "実行"],
    ["記事がペインを切り替えない枠は「SQL を実行」", false, "SQL を実行"],
  ])("実行する前の案内は、%sを指す", async (_, controlsPanes, name) => {
    await mountArticle(createSession());
    await connect(controlsPanes);
    expect(container.textContent).toContain(`「${name}」を押すと、ここに結果が出ます。`);
  });

  const openFocusable = async (controlsPanes: boolean) => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    layout.narrow = false;
    await mountArticle(createSession());
    await connect(controlsPanes);
  };
  const focusIn = (testId: string, label: string) =>
    act(() =>
      [...(byTestId(testId)?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])]
        .find((element) => element.textContent === label)
        ?.focus(),
    );

  it("SQL の切り替えのタブにフォーカスがあるまま記事のバーの配置に替わると、選んでいるペインへ移す", async () => {
    await openFocusable(false);
    await clickIn("playground-code-sql-switch", "テーブル");
    focusIn("playground-code-sql-switch", "テーブル");
    await connect(true);

    expect(document.activeElement).toBe(container.querySelector("[data-pane]:not([hidden])"));
  });

  it("「テーブル」を選んだまま記事のバーから上下の配置に替わると、SQL の切り替えの選んでいるタブへ移す", async () => {
    await openFocusable(true);
    await act(async () => {
      articleLink.receive({ type: "show-pane", version: 1, pane: "preview", focus: false });
    });
    await clickIn("playground-code-sql-switch", "テーブル");
    focusIn("playground-code-sql-switch", "テーブル");
    await connect(false);

    expect(document.activeElement?.textContent).toBe("テーブル");
    expect(document.activeElement?.getAttribute("role")).toBe("tab");
  });

  it("エディタを選んだまま上下の配置に替わると、SQL の入力欄の領域へ移す", async () => {
    await openFocusable(true);
    await act(async () => {
      articleLink.receive({ type: "show-pane", version: 1, pane: "editor", focus: false });
    });
    act(() => byTestId("playground-code-menu")?.focus());
    await connect(false);

    expect(document.activeElement).toBe(byTestId("playground-code-sql-query")?.closest("section"));
  });

  it.each([
    ["テーブル", false],
    ["ER 図", false],
    ["結果", true],
  ])(
    "記事がペインを切り替える間、SQL の切り替えで「%s」を選ぶと、件数と時間を出すかが %s になる",
    async (label, shownSummary) => {
      layout.narrow = true;
      await mountArticle(createSession());
      await connect(true);
      await act(async () => {
        articleLink.receive({ type: "run", version: 1 });
      });
      await act(async () => {
        articleLink.receive({ type: "show-pane", version: 1, pane: "preview", focus: false });
      });
      await clickIn("playground-code-sql-switch", label);

      expect(container.querySelector("[data-sql-result-summary]:not([data-hidden])") !== null).toBe(
        shownSummary,
      );
      expect(container.querySelector("[data-sql-result-header]")).not.toBeNull();
    },
  );
});

describe("SqlOnlyView の読み込みの失敗", () => {
  type Sent = { type: string; id?: number };
  const workers: EventTarget[] = [];
  const answer = (worker: EventTarget | undefined, data: unknown) =>
    worker?.dispatchEvent(new MessageEvent("message", { data }));
  /** init の応答はテストが返し、run と probe には届いた直後に答える Web Worker。 */
  function FakeWorker() {
    const rows = [["todos", "todos", null, null, false, false, null, null, null, null, "1", null]];
    const result = {
      fields: [],
      fieldTypes: [],
      rows,
      affectedRows: 0,
      totalRows: 1,
      truncated: false,
    };
    const worker = Object.assign(new EventTarget(), {
      postMessage: ({ type, id }: Sent) => {
        if (type === "probe") queueMicrotask(() => answer(worker, { type: "probed", id }));
        if (type !== "run") return;
        const response = { results: [result], ms: 1 };
        queueMicrotask(() => answer(worker, { type: "response", id, response }));
      },
      terminate: () => undefined,
    });
    workers.push(worker);
    return worker;
  }

  const failure = { type: "init-failed", error: { message: "読み込めません" } };
  const unreadable = "読めませんでした";
  const open = async (narrow = false) => {
    workers.length = 0;
    vi.stubGlobal("Worker", FakeWorker);
    layout.narrow = narrow;
    const session = createSqlSession(project, undefined, undefined, {
      register: () => () => undefined,
    });
    await mount(session);
    return session;
  };
  const run = () => act(async () => byTestId("playground-code-run")?.click());
  const reply = (data: unknown) => act(async () => void answer(workers.at(-1), data));
  const failTwice = async () => {
    await run();
    await reply(failure);
    await reply(failure);
  };
  const openEr = () =>
    act(async () => {
      [
        ...container.querySelectorAll<HTMLButtonElement>(
          '[data-testid="playground-code-panel-tabs"] [role="tab"]',
        ),
      ]
        .find((element) => element.textContent === "ER 図")
        ?.click();
    });
  const tables = () => byTestId("playground-code-tables")?.textContent;
  const er = () => byTestId("playground-code-er")?.textContent;
  const todos = () => byTestId("playground-code-table-name-todos");

  it("読み込み中に実行して 2 回続けて失敗した後は、ER 図を開いても読み込まずに失敗の表示を出す", async () => {
    const session = await open();
    await failTwice();
    expect(session.phase.getSnapshot().kind).toBe("failed");
    expect(tables()).toContain(unreadable);

    await openEr();
    expect(er()).toContain(unreadable);
    expect(workers).toHaveLength(2);
  });

  it("狭い配置で 2 回続けて失敗した後に広い配置へ替えても、一覧は読み込まない", async () => {
    await open(true);
    await failTwice();
    resize(false);
    await act(async () => {});

    expect(tables()).toContain(unreadable);
    expect(workers).toHaveLength(2);
  });

  it("失敗の後の次の実行が成功すると、一覧と ER 図を読み直す", async () => {
    await open();
    await failTwice();
    await run();
    await openEr();
    await reply({ type: "ready" });

    expect(workers).toHaveLength(3);
    expect(er()).not.toContain(unreadable);
    expect(er()).toContain("todos");
    expect(todos()).not.toBeNull();
  });

  it.each([
    [
      "確認を出さない戻し",
      async (session: SqlSession) => {
        session.pendingReset.start();
        await session.pendingReset.commit();
      },
    ],
    ["確認の後の戻し", (session: SqlSession) => session.reset()],
  ])("失敗の後に%sをすると、一覧を読み直す", async (_, reset) => {
    const session = await open();
    await failTwice();
    await act(() => reset(session));
    await reply({ type: "ready" });

    expect(workers).toHaveLength(3);
    expect(todos()).not.toBeNull();
  });

  it("失敗の後の確認を出さない戻しを取り消すと、読み込まない", async () => {
    const session = await open();
    await failTwice();
    await act(async () => {
      session.pendingReset.start();
      session.pendingReset.undo();
    });
    await openEr();

    expect(er()).toContain(unreadable);
    expect(workers).toHaveLength(2);
  });

  it("実行せずに最初の読み込みだけが失敗した後に ER 図を開くと、読み込み直す", async () => {
    const session = await open();
    await reply(failure);
    await reply(failure);
    expect(session.executed.getSnapshot()).toBe(false);
    const before = workers.length;

    await openEr();
    expect(workers).toHaveLength(before + 1);
  });
});
