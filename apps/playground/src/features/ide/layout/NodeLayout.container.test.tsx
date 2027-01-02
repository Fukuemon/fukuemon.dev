// @vitest-environment jsdom
import { undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import type { BootOptions, NodeRuntime } from "@fukuemon/node-runtime";
import { parseFrameMessage } from "@fukuemon/playground-project/messages";
import { createRuntimeBridge } from "@fukuemon/runtime-bridge";
import type { DatabaseStatus, SqlResponse } from "@fukuemon/sql-runtime";
import { createInProcessDatabase } from "@fukuemon/sql-runtime/testing";
import { type NoticeItem, ToastProvider, useNoticeCenter } from "@fukuemon/ui";
import { useLayoutEffect } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { parseRuntimes } from "../../../domain/runtime/runtimes";
import { articleLink } from "../../../infrastructure/article-link/article-connection";
import { TERMINAL_IDLE_HINT } from "../session/messages.logic";
import { NodeLayout } from "./NodeLayout.container";
import { createNodeSession } from "../session/session.adapter";
import {
  fakeNodeSession,
  fakeRuntime,
  fakeShellTerminal,
  fakeWorkerSqlDatabase,
} from "../session/fake-session.adapter";
import { createStore } from "../../../shared/store/store";
import type { Startup } from "../session/session-state.logic";

const { written } = vi.hoisted((): { written: string[] } => ({ written: [] }));

vi.mock("@xterm/xterm/css/xterm.css", () => ({}));
vi.mock("@xterm/addon-fit", () => ({
  /** 何もしないアドオンの代わり。`new` で作られるので、function にする。 */
  FitAddon: function () {
    return {};
  },
}));
vi.mock("@xterm/xterm", () => ({
  /** xterm.js の端末の代わり。書いた文字を written に残す。`new` で作られるので、function にする。 */
  Terminal: function () {
    return {
      options: {},
      cols: 80,
      rows: 24,
      loadAddon() {},
      open() {},
      focus() {},
      dispose() {},
      attachCustomKeyEventHandler() {},
      write(data: string, callback?: () => void) {
        written.push(data);
        callback?.();
      },
      onData: () => ({ dispose: () => {} }),
    };
  },
}));

const emptyRects: DOMRect[] = [];
const emptyRectList: DOMRectList = {
  length: 0,
  item: () => null,
  [Symbol.iterator]: () => emptyRects.values(),
};

beforeEach(() => {
  written.length = 0;
  vi.stubGlobal("ResizeObserver", function () {
    return { observe() {}, unobserve() {}, disconnect() {} };
  });
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  Object.defineProperty(Range.prototype, "getClientRects", {
    configurable: true,
    value: () => emptyRectList,
  });
  Object.defineProperty(HTMLElement.prototype, "checkVisibility", {
    configurable: true,
    value(this: HTMLElement) {
      return this.isConnected && this.closest("[hidden]") === null;
    },
  });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(Range.prototype, "getClientRects");
  Reflect.deleteProperty(HTMLElement.prototype, "checkVisibility");
  vi.unstubAllGlobals();
});

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

/** 記事の枠の画面を、起動の前の状態で開く。 */
const open = async ({
  supported = true,
  projectId,
}: { supported?: boolean; projectId?: string } = {}) => {
  const boot = vi.fn((_options: BootOptions) => new Promise<NodeRuntime>(() => {}));
  const session = createNodeSession({
    project: nodeDefaultProject,
    saved: { kind: "empty" },
    storage: {
      load: async () => ({ kind: "empty" as const }),
      save: async () => undefined,
      clear: async () => undefined,
    },
    embedded: true,
    boot,
    checkSupport: async () =>
      supported ? { supported } : { supported, reason: "unsupported-engine" },
  });
  await act(async () => {
    render(
      <ToastProvider>
        <NodeLayout
          embedded
          panes={{ node: true, sql: false }}
          selection={parseRuntimes("?runtimes=node")}
          session={session}
          projectId={projectId}
        />
      </ToastProvider>,
    );
  });
  await act(async () => {
    await nextFrame();
  });
  return session;
};

const editorView = () => {
  const content = document.querySelector<HTMLElement>(".cm-content");
  const view = content && EditorView.findFromDOM(content);
  if (!view) throw new Error("EditorView が無い");
  return view;
};

describe("NodeLayout（記事の埋め込みの起動前）", () => {
  it("端末に起動の案内を出し、起動を始めると消す", async () => {
    const session = await open();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "ターミナル" }));
    });
    const before = written.join("");

    await act(async () => {
      void session.run();
    });

    expect({
      before: before.includes(TERMINAL_IDLE_HINT),
      after: written.join("").split("\u001Bc").at(-1)?.includes(TERMINAL_IDLE_HINT),
    }).toStrictEqual({ before: true, after: false });
  });

  it("起動の前から、状態の行を出す", async () => {
    await open();

    expect(screen.getByTestId("playground-code-status-bar")).toBeTruthy();
  });

  it("開いた直後に、エディタにフォーカスを置かない", async () => {
    await open();

    expect(editorView().hasFocus).toBe(false);
  });

  it("初期の状態に戻した後は、元に戻すで前の書き換えが戻らない", async () => {
    // constraint: 起動の途中の「初期の状態に戻す」は起動を待つので、起動を始めない枠で確かめる
    const session = await open({ supported: false });
    await act(async () => {
      // constraint: 挿入の履歴は全文の置き換えで消えるので、消した文字を書き戻せる削除で確かめる
      editorView().dispatch({ changes: { from: 0, to: 6 } });
    });

    await act(async () => {
      await session.reset();
    });
    await act(async () => {
      undo(editorView());
    });

    expect(editorView().state.doc.toString()).toBe(nodeDefaultProject.files["index.ts"]);
  });

  it("起動の前にファイルのツリーからファイルを作れる", async () => {
    const session = await open();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ファイルの一覧" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "新しいファイル" }));
    });
    const field = document.querySelector<HTMLInputElement>(
      '[data-testid="playground-code-files"] input',
    );
    if (!field) throw new Error("名前の欄が無い");
    await act(async () => {
      fireEvent.change(field, { target: { value: "added.js" } });
      fireEvent.keyDown(field, { key: "Enter" });
    });

    const tree = session.workspace.getSnapshot().files?.tree.getSnapshot();
    expect(tree?.map((entry) => entry.path)).toContain("added.js");
  });

  it("ディレクトリの無い教材は一覧を閉じて開き、ボタンで開閉してもエディタを作り直さない", async () => {
    await open();
    const toggle = screen.getByRole("button", { name: "ファイルの一覧" });
    const files = () => screen.getByTestId("playground-code-files").closest("[hidden]");
    const before = editorView();
    const closed = { expanded: toggle.getAttribute("aria-expanded"), hidden: files() !== null };

    await act(async () => {
      fireEvent.click(toggle);
    });

    expect({
      closed,
      open: { expanded: toggle.getAttribute("aria-expanded"), hidden: files() !== null },
      controls: document.getElementById(toggle.getAttribute("aria-controls") ?? "") !== null,
      sameEditor: editorView() === before,
    }).toStrictEqual({
      closed: { expanded: "false", hidden: true },
      open: { expanded: "true", hidden: false },
      controls: true,
      sameEditor: true,
    });
  });
});

/** 幅を切り替えられる matchMedia を置き、狭い画面で始める。返す関数で幅を替える。 */
const stubNarrowScreen = ({ short = false } = {}) => {
  let narrow = true;
  const listeners = new Set<(event: Event) => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query.includes("max-height") ? short : narrow && query.includes("max-width");
    },
    addEventListener: (_: string, listener: (event: Event) => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: (event: Event) => void) =>
      listeners.delete(listener),
  }));
  return (next: boolean) =>
    act(async () => {
      narrow = next;
      for (const listener of listeners) listener(new Event("change"));
    });
};

describe("NodeLayout の保存の状態", () => {
  it("狭い配置は状態の行を出さず、保存の状態を「保存」の説明にする", async () => {
    stubNarrowScreen();
    await open();

    const save = screen.getByTestId("playground-code-save");
    const description = document.getElementById(save.getAttribute("aria-describedby") ?? "");

    expect({
      row: screen.queryByTestId("playground-code-status-bar") !== null,
      description: description?.textContent,
    }).toStrictEqual({ row: false, description: "保存済み" });
  });

  it("読み込みを待つ間は、見える表示を足さず、「保存」の説明にだけ「読み込み中」を入れる", async () => {
    stubNarrowScreen();
    const session = await open();
    await act(async () => {
      void session.run();
    });

    const save = screen.getByTestId("playground-code-save");
    const description = document.getElementById(save.getAttribute("aria-describedby") ?? "");

    expect({
      description: description?.textContent,
      shown: screen.queryAllByText("読み込み中").filter((element) => element !== description)
        .length,
    }).toStrictEqual({ description: "読み込み中", shown: 0 });
  });

  it("配置を替えても、手動の保存の完了の印を保つ", async () => {
    const resize = stubNarrowScreen();
    await open();
    await act(async () => {
      fireEvent.click(screen.getByTestId("playground-code-save"));
    });
    const narrow = screen.queryByTestId("playground-code-save-done") !== null;

    await resize(false);

    expect({
      narrow,
      wide: screen.queryByTestId("playground-code-save-done") !== null,
    }).toStrictEqual({ narrow: true, wide: true });
  });
});

// constraint: articleLink の接続はファイルの中で残るので、接続の前の状態から始めるこの describe を、接続する describe の先に置く
const isState = (message: unknown): message is { type: "state"; pane: unknown } =>
  typeof message === "object" && message !== null && "type" in message && message.type === "state";

const first = <T,>([head]: T[]): T => {
  if (head === undefined) throw new Error("要素が無い");
  return head;
};

describe("NodeLayout（記事の上下の配置と再接続）", () => {
  const posted = vi.fn();
  const receive = (message: Parameters<typeof articleLink.receive>[0]) =>
    act(async () => {
      articleLink.receive(message);
    });
  const connect = (controlsPanes: boolean) =>
    receive({ type: "connect", version: 1, controlsPanes });

  beforeEach(() => {
    posted.mockClear();
    vi.spyOn(window, "postMessage").mockImplementation(posted);
  });

  const mount = async (overrides: Parameters<typeof fakeNodeSession>[0] = {}) => {
    const session = fakeNodeSession({
      project: { ...nodeDefaultProject, database: true },
      database: fakeWorkerSqlDatabase(),
      runtime: createStore(Promise.resolve({ kind: "idle" as const })),
      ...overrides,
    });
    await act(async () => {
      render(
        <ToastProvider>
          <NodeLayout
            embedded
            panes={{ node: true, sql: true }}
            selection={parseRuntimes("?runtimes=sql,node")}
            session={session}
            projectId="intro/db"
          />
        </ToastProvider>,
      );
    });
    await connect(false);
  };

  const statePane = (): unknown =>
    posted.mock.calls
      .map(([message]: unknown[]) => message)
      .filter(isState)
      .at(-1)?.pane;
  const panelTabs = () => screen.getByTestId("playground-code-panel-tabs");
  const click = (container: HTMLElement, name: string) =>
    act(async () => {
      fireEvent.click(
        first(within(container).getAllByRole("tab", { name: (label) => label.startsWith(name) })),
      );
    });
  const selectedIn = (testId: string) =>
    screen.getByTestId(testId).querySelector('[role="tab"][aria-selected="true"]')?.textContent;
  const shown = () => ({ tab: selectedIn("playground-code-panel-tabs"), pane: statePane() });
  const controlledPane = () =>
    document.querySelector("[data-pane]:not([hidden])")?.getAttribute("data-pane");

  it.each([
    ["ペインを切り替える", true, false],
    ["ペインを切り替えない", false, true],
  ])(
    "記事が%sとき、記事の save と run は 1 回ずつ働き、枠の「保存」と「実行」の有無がそろう",
    async (_, controlsPanes, shown) => {
      const save = vi.fn(async () => ({ result: "saved" as const, reruns: false }));
      const run = vi.fn(async () => undefined);
      await mount({ save, run });
      await connect(controlsPanes);
      await receive({ type: "save", version: 1 });
      await receive({ type: "run", version: 1 });

      expect({
        save: screen.queryByTestId("playground-code-save") !== null,
        run: screen.queryByTestId("playground-code-run") !== null,
        calls: [save.mock.calls.length, run.mock.calls.length],
      }).toStrictEqual({ save: shown, run: shown, calls: [1, 1] });
    },
  );

  it("npm install の途中を記事へ知らせ、起動に失敗したら途中でないと知らせる", async () => {
    const bootFailed = createStore(false);
    await mount({
      startup: createStore<Startup>({ kind: "installing", autoStart: false }),
      bootFailed,
    });
    const installs = () =>
      posted.mock.calls
        .map(([message]: unknown[]) => parseFrameMessage(message))
        .flatMap((message) => (message?.type === "install-state" ? [message.installing] : []));
    const before = installs().at(-1);
    posted.mockClear();
    await act(async () => bootFailed.set(true));

    expect([before, installs()]).toStrictEqual([true, [false]]);
  });

  it("記事が枠の帯を求めると、ペインを切り替える間も「保存」と「実行」を出し、取り下げると外す", async () => {
    await mount();
    await connect(true);
    const parts = () => ({
      save: screen.queryByTestId("playground-code-save") !== null,
      run: screen.queryByTestId("playground-code-run") !== null,
    });
    await receive({ type: "place-actions", version: 1, inFrame: true, request: 1 });
    const placed = parts();
    await receive({ type: "place-actions", version: 1, inFrame: false, request: 2 });
    const removed = parts();
    await connect(false);

    expect({ placed, removed }).toStrictEqual({
      placed: { save: true, run: true },
      removed: { save: false, run: false },
    });
  });

  it("帯の「実行」にフォーカスがあるまま記事のバーへ移ると、選んでいるペインへ移す", async () => {
    await mount();
    await connect(true);
    await receive({ type: "place-actions", version: 1, inFrame: true, request: 1 });
    await receive({ type: "show-pane", version: 1, pane: "editor", focus: false });
    screen.getByTestId("playground-code-run").focus();

    await receive({ type: "place-actions", version: 1, inFrame: false, request: 2 });
    await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    const pane = document.activeElement?.closest("[data-pane]")?.getAttribute("data-pane");
    // constraint: 入力の領域にフォーカスを残して接続し直すと、jsdom に無い checkVisibility を呼ぶ
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    await connect(false);

    expect(pane).toBe("editor");
  });

  it.each([
    ["PC の記事の枠は、幅が狭く低くても", false, undefined, true],
    ["帯に置くよう求めない記事の枠は", true, undefined, true],
    ["記事のバーに出すと知らせた記事の枠は", true, false, false],
    ["帯に出すよう求めた記事の枠は", true, true, false],
  ])("%s、状態の行の有無が「保存」の置き場に合う", async (_, controlsPanes, inFrame, row) => {
    stubNarrowScreen({ short: true });
    await mount();
    await connect(controlsPanes);
    if (inFrame !== undefined) {
      await receive({ type: "place-actions", version: 1, inFrame, request: 1 });
    }

    expect(screen.queryByTestId("playground-code-status-bar") !== null).toBe(row);
    // constraint: 接続は次のテストに残るので、次の画面が始める配置を戻す
    await connect(false);
  });

  it("初めは runtimes の先頭が sql でも「プレビュー」を選び、下のタブを順に並べる", async () => {
    await mount();

    const list = first(within(panelTabs()).getAllByRole("tablist"));
    expect({
      labels: within(list)
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
      name: list.getAttribute("aria-label"),
      ...shown(),
    }).toStrictEqual({
      labels: ["プレビュー", "ログ", "コンソール", "ネットワーク", "ターミナル", "SQL", "ER 図"],
      name: "プレビュー、ログ、コンソール、ネットワーク、ターミナル、SQL、ER 図",
      tab: "プレビュー",
      pane: "preview",
    });
  });

  it("SQL のペインの実行する前の案内は、「SQL を実行」を指す", async () => {
    await mount();
    await click(panelTabs(), "SQL");

    expect(panelTabs().textContent).toContain("「SQL を実行」を押すと、ここに結果が出ます。");
  });

  it.each([
    ["ターミナル", "terminal"],
    ["ログ", "log"],
    ["コンソール", "log"],
    ["SQL", "sql"],
  ])("下のタブの「%s」は、配置を替えて戻しても残る", async (label, pane) => {
    await mount();
    await click(panelTabs(), label);
    const stacked = shown();
    await connect(true);
    const controlled = { visible: controlledPane(), pane: statePane() };
    await connect(false);

    expect({ stacked, controlled, again: shown() }).toStrictEqual({
      stacked: { tab: label, pane },
      controlled: { visible: pane, pane },
      again: { tab: label, pane },
    });
  });

  it("記事が選んだターミナルとプレビューは、上下の配置の下のタブに出る", async () => {
    await mount();
    const tabs: unknown[] = [];
    for (const pane of ["terminal", "preview"] as const) {
      await connect(true);
      await receive({ type: "show-pane", version: 1, pane, focus: false });
      await connect(false);
      tabs.push(shown());
    }

    expect(tabs).toStrictEqual([
      { tab: "ターミナル", pane: "terminal" },
      { tab: "プレビュー", pane: "preview" },
    ]);
  });

  it("ER 図は、記事のペインの SQL の切り替えにも残り、下のタブの SQL は結果に戻す", async () => {
    await mount();
    await click(panelTabs(), "ER 図");
    const stacked = shown();
    await connect(true);
    const controlled = { item: selectedIn("playground-code-sql-switch"), pane: statePane() };
    await connect(false);
    const again = shown();
    await click(panelTabs(), "SQL");
    await connect(true);

    expect({
      stacked,
      controlled,
      again,
      result: selectedIn("playground-code-sql-switch"),
    }).toStrictEqual({
      stacked: { tab: "ER 図", pane: "sql" },
      controlled: { item: "ER 図", pane: "sql" },
      again: { tab: "ER 図", pane: "sql" },
      result: "結果",
    });
  });

  it("記事のペインで選んだテーブルと ER 図は、配置を替えて戻しても残る", async () => {
    await mount();
    await connect(true);
    await receive({ type: "show-pane", version: 1, pane: "sql", focus: false });
    const sqlSwitch = () => screen.getByTestId("playground-code-sql-switch");
    await click(sqlSwitch(), "テーブル");
    await connect(false);
    const tables = shown();
    await connect(true);
    const kept = selectedIn("playground-code-sql-switch");
    await click(sqlSwitch(), "ER 図");
    await connect(false);

    expect({ tables, kept, er: shown() }).toStrictEqual({
      tables: { tab: "SQL", pane: "sql" },
      kept: "テーブル",
      er: { tab: "ER 図", pane: "sql" },
    });
  });

  it("コンソールを見た後にプレビューへ移り、記事が「ログ」を指定すると、コンソールを選ぶ", async () => {
    await mount();
    await click(panelTabs(), "コンソール");
    await click(panelTabs(), "プレビュー");
    await connect(true);
    await receive({ type: "show-pane", version: 1, pane: "log", focus: false });
    await connect(false);

    expect(shown()).toStrictEqual({ tab: "コンソール", pane: "log" });
  });

  it("エディタを選んで上下の配置に替わると、下のタブは直前のままで、選んだ時に state を替える", async () => {
    await mount();
    await click(panelTabs(), "ログ");
    await connect(true);
    await receive({ type: "show-pane", version: 1, pane: "editor", focus: false });
    await connect(false);
    const released = shown();
    await click(panelTabs(), "ログ");
    const chosen = shown();
    await connect(true);

    expect({ released, chosen, visible: controlledPane() }).toStrictEqual({
      released: { tab: "ログ", pane: "editor" },
      chosen: { tab: "ログ", pane: "log" },
      visible: "log",
    });
  });
});

describe("NodeLayout（記事との接続）", () => {
  const connect = (controlsPanes: boolean) =>
    act(async () => {
      articleLink.receive({ type: "connect", version: 1, controlsPanes });
    });
  const posted = vi.fn();
  const sentOf = (type: string) =>
    posted.mock.calls.filter(([message]) => JSON.stringify(message).includes(`"type":"${type}"`));
  const showPane = (pane: "editor" | "log") =>
    act(async () => {
      articleLink.receive({ type: "show-pane", version: 1, pane, focus: false });
    });

  beforeEach(() => {
    posted.mockClear();
    vi.spyOn(window, "postMessage").mockImplementation(posted);
  });

  it("2 回目の connect では配置だけを替え、ready と state を返し直す", async () => {
    await open({ projectId: "intro/hello" });
    // constraint: 前のテストの接続が残る枠は開いた時点で ready を送るので、この先の connect の分だけを数える
    posted.mockClear();
    await connect(true);
    await showPane("log");
    const tabs = () => screen.queryByTestId("playground-code-mobile-tabs") !== null;
    const connected = tabs();
    await connect(false);
    const released = {
      narrowTabs: tabs(),
      run: screen.queryByTestId("playground-code-run") !== null,
      bottomTabs: screen.queryByTestId("playground-code-panel-tabs") !== null,
    };
    await connect(true);

    expect({
      connected,
      released,
      again: tabs(),
      logHidden: document.querySelector("[data-pane=log]")?.hasAttribute("hidden"),
      ready: sentOf("ready").length,
    }).toStrictEqual({
      connected: false,
      released: { narrowTabs: false, run: true, bottomTabs: true },
      again: false,
      logHidden: false,
      ready: 3,
    });
    expect(sentOf("state").at(-1)?.[0]).toMatchObject({ pane: "log", boot: "idle" });
  });

  it("値の変わらない描き直しでは、同じ state を続けて送らない", async () => {
    await open({ projectId: "intro/hello" });
    await connect(true);
    await showPane("editor");
    const before = sentOf("state").length;
    // constraint: 入力中の値は Toolbar が読むので、記事に知らせる値を変えずに描き直しが起きる
    await act(async () => {
      articleLink.receive({ type: "set-typing", version: 1, typing: true, hideFileTabs: false });
    });
    await act(async () => {
      articleLink.receive({ type: "set-typing", version: 1, typing: false, hideFileTabs: false });
    });

    expect(sentOf("state")).toHaveLength(before);
  });

  const settle = () =>
    act(async () => {
      await nextFrame();
    });
  const openConnected = async (controlsPanes: boolean) => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    await open({ projectId: "intro/hello" });
    await connect(controlsPanes);
    await settle();
  };
  const tabNamed = (name: string) =>
    within(screen.getByTestId("playground-code-panel-tabs")).getByRole("tab", { name });

  it("プレビューで開いたパスは、配置が替わっても残る", async () => {
    const port = {
      port: 3000,
      url: "https://abc.example.test/__uk/3000/",
      relayUrl: "https://abc.example.test/__relay/3000",
      sandbox: "",
      allow: "",
    };
    const session = fakeNodeSession({
      // constraint: 画面が出る前は、欄を使えず URL を出さない
      screenShown: createStore(true),
      workspace: createStore({
        runtime: fakeRuntime({
          ports: Object.assign(createStore([port]), { attachPreview: () => () => {} }),
        }),
        log: createStore([]),
        terminal: fakeShellTerminal(),
      }),
    });
    await act(async () => {
      render(
        <ToastProvider>
          <NodeLayout
            embedded
            panes={{ node: true, sql: false }}
            projectId="intro/hello"
            selection={parseRuntimes("?runtimes=node")}
            session={session}
          />
        </ToastProvider>,
      );
    });
    await connect(false);
    const url = () => screen.getByTestId<HTMLInputElement>("playground-code-url");
    await act(async () => {
      fireEvent.change(url(), { target: { value: "localhost:3000/api" } });
      fireEvent.keyDown(url(), { key: "Enter" });
    });
    const before = url();

    await connect(true);
    await showPane("editor");
    await settle();

    expect(url()).not.toBe(before);
    expect(url().value).toBe("localhost:3000/api");
  });

  it("下のタブにフォーカスがあるまま記事のバーの配置に替わると、選んでいるペインへ移す", async () => {
    await openConnected(false);
    await act(async () => {
      fireEvent.click(tabNamed("ログ"));
    });
    act(() => tabNamed("ログ").focus());

    await connect(true);
    await settle();

    expect(document.activeElement).toBe(document.querySelector("[data-pane=log]"));
  });

  it("ペインの中の操作にフォーカスがあるまま上下の配置に替わると、下の選んでいるタブへ移す", async () => {
    await openConnected(true);
    await showPane("log");
    const inPane = document.querySelector<HTMLElement>('[data-pane=log] [role="tab"]');
    act(() => inPane?.focus());

    await connect(false);
    await settle();

    expect(document.activeElement).toBe(tabNamed("ログ"));
  });

  it("エディタを選んだまま上下の配置に替わると、エディタの領域へ移す", async () => {
    await openConnected(true);
    await showPane("editor");
    act(() => screen.getByRole("button", { name: "ファイル" }).focus());

    await connect(false);
    await settle();

    expect(document.activeElement).toBe(
      screen.getByTestId("playground-code-editor-area").querySelector("section"),
    );
  });

  it("替わった後も見えている操作のフォーカスは動かさない", async () => {
    const resize = stubNarrowScreen();
    await openConnected(true);
    await showPane("editor");
    const picker = screen.getByRole("button", { name: "ファイル" });
    act(() => picker.focus());

    await resize(false);
    await settle();

    expect(document.activeElement).toBe(picker);
  });

  // constraint: 記事の側かほかのウィンドウにフォーカスが移ると、要素は activeElement のまま focusout を受け、document.hasFocus() が偽になる
  it("記事の側を操作している間と、ほかのウィンドウを使っている間は、枠の中へフォーカスを移さない", async () => {
    await openConnected(false);
    act(() => tabNamed("ログ").focus());
    await act(async () => {
      fireEvent.focusOut(tabNamed("ログ"));
      vi.mocked(document.hasFocus).mockReturnValue(false);
    });

    await connect(true);
    await settle();

    expect(document.activeElement).toBe(document.body);
  });
});

describe("NodeLayout（別のタブが DB を使う間）", () => {
  const title = "DB は別のタブで使っています";
  const notices: { items: readonly NoticeItem[] } = { items: [] };
  function Notices() {
    const center = useNoticeCenter();
    useLayoutEffect(() => {
      notices.items = center?.items ?? [];
    });
    return null;
  }

  it("結果、テーブルの一覧、ER 図、お知らせに理由を出し、使えるようになると読み直して消す", async () => {
    const status = createStore<DatabaseStatus>({ kind: "in-use" });
    const run = async (): Promise<SqlResponse> =>
      status.getSnapshot().kind === "in-use"
        ? { error: { message: "断られた理由" }, ms: 0 }
        : { results: [], ms: 1 };
    const running = { runtime: fakeRuntime(), log: createStore([]), terminal: fakeShellTerminal() };
    await act(async () => {
      render(
        <ToastProvider>
          <NodeLayout
            embedded={false}
            panes={{ node: true, sql: true }}
            selection={parseRuntimes("?runtimes=node,sql")}
            session={fakeNodeSession({
              project: { ...nodeDefaultProject, database: true },
              database: fakeWorkerSqlDatabase({ status, run }),
              runtime: createStore(Promise.resolve({ kind: "running" as const, ...running })),
              workspace: createStore(running),
            })}
          />
          <Notices />
        </ToastProvider>,
      );
    });
    const textOf = (testId: string) => screen.getByTestId(testId).textContent;
    const press = (element: HTMLElement) => act(async () => void fireEvent.click(element));
    const titles = () => notices.items.map((item) => item.title);

    await press(screen.getByRole("tab", { name: "SQL" }));
    await press(screen.getByTestId("playground-code-tables-toggle"));
    await press(screen.getByTestId("playground-code-sql-run"));
    await vi.waitFor(() => {
      expect(textOf("playground-code-tables")).toContain(
        "DB を別のタブで使っているため、テーブルを読めません。",
      );
    });
    expect(textOf("playground-code-sql-result")).toContain(title);
    expect(titles()).toContain(title);

    await act(async () => status.set({ kind: "ready" }));
    await vi.waitFor(() => {
      expect(textOf("playground-code-tables")).toContain("テーブルがありません");
    });
    expect(textOf("playground-code-sql-result")).toContain("まだ実行していません");
    expect(textOf("playground-code-sql-result")).not.toContain("断られた理由");
    expect(titles()).not.toContain(title);

    await act(async () => status.set({ kind: "in-use" }));
    await press(screen.getByRole("tab", { name: "ER 図" }));
    await vi.waitFor(() => {
      expect(textOf("playground-code-er")).toContain(
        "DB を別のタブで使っているため、ER 図を読めません。",
      );
    });
    await act(async () => status.set({ kind: "ready" }));
    await vi.waitFor(() => {
      expect(textOf("playground-code-er")).toContain("テーブルがありません");
    });
    expect(textOf("playground-code-er")).not.toContain("別のタブ");
  });

  it.each([
    ["テーブルの一覧", "playground-code-tables", ["SQL"], "playground-code-tables-toggle"],
    ["ER 図", "playground-code-er", ["ER 図"], undefined],
  ])(
    "%sを開いたまま、別のタブが手放した後に戻しを確定しても、確認を出さずに戻る",
    { timeout: 20_000 },
    async (_, testId, tabs, toggle) => {
      vi.stubGlobal("indexedDB", { databases: async () => [] });
      localStorage.clear();
      let release: () => void = () => undefined;
      const deleted = vi.fn();
      const session = createNodeSession({
        project: { ...nodeDefaultProject, database: true },
        saved: { kind: "empty" },
        storage: {
          load: async () => ({ kind: "empty" as const }),
          save: async () => undefined,
          clear: async () => undefined,
        },
        embedId: "intro/db",
        boot: async () => fakeRuntime(),
        createDatabase: (options) => {
          const fake = createInProcessDatabase(options);
          release = fake.useElsewhere();
          const clear = async () => {
            await fake.database.clear();
            deleted();
          };
          return { ...fake.database, clear };
        },
        bridge: createRuntimeBridge(),
      });
      await act(async () => {
        render(
          <ToastProvider>
            <NodeLayout
              embedded={false}
              panes={{ node: true, sql: true }}
              selection={parseRuntimes("?runtimes=node,sql")}
              session={session}
            />
          </ToastProvider>,
        );
      });
      const press = (element: HTMLElement) => act(async () => void fireEvent.click(element));
      for (const name of tabs) await press(screen.getByRole("tab", { name }));
      if (toggle) await press(screen.getByTestId(toggle));
      await vi.waitFor(() => {
        expect(screen.getByTestId(testId).textContent).toContain("別のタブ");
      });
      await act(async () => {
        session.pendingReset.start();
        release();
      });

      // constraint: act の中では、React が描画を microtask の外にまとめ、確定の途中の読み直しが起きない
      Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
      const committed = await session.pendingReset.commit();
      Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

      expect({
        committed,
        confirm: session.pendingReset.confirmRequested.getSnapshot(),
        deleted: deleted.mock.calls.length,
      }).toStrictEqual({ committed: true, confirm: false, deleted: 1 });
    },
  );
});
