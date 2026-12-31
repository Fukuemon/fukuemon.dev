import type { ConsoleRecord } from "@fukuemon/node-runtime";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import {
  fakeRuntime,
  fakeShellTerminal,
  fakeWorkerSqlDatabase,
} from "../features/ide/session/fake-session.adapter";
import type { LogLine } from "../features/ide/session/launch/log-lines.logic";
import type { NodeSession } from "../features/ide/session/session.adapter";
import type { Startup } from "../features/ide/session/session-state.logic";
import { nodeDefaultProject } from "../domain/project/defaults";
import { createStore } from "../shared/store/store";
import { nodeSession, renderNode } from "./notices-harness";

afterEach(cleanup);
beforeEach(async () => {
  await page.viewport(1280, 800);
});

const byId = (id: string) => screen.getByTestId(`playground-code-${id}`);
const queryById = (id: string) => screen.queryByTestId(`playground-code-${id}`);
const panels = () => within(byId("panel-tabs"));
const tab = (name: string | RegExp) => panels().getByRole("tab", { name });
const fold = () => byId("panel-fold");
const separator = () => screen.queryByRole("separator", { name: "ターミナルの高さ" });
const selectedTabs = () => panels().queryAllByRole("tab", { selected: true });
const click = (element: Element) =>
  act(async () => {
    fireEvent.click(element);
  });
const press = (keys: string) => act(async () => userEvent.keyboard(keys));
const resize = async (width: number, height = 800) => {
  await act(async () => page.viewport(width, height));
  await waitFor(() => expect(queryById("mobile-tabs") !== null).toBe(width < 768));
};
const openPanelAction = async (name: string) => {
  await click(await screen.findByTestId("playground-code-notice-count"));
  await click(within(byId("notice-panel")).getByRole("button", { name }));
};

const PORT = {
  port: 5173,
  url: "https://preview.example.test/__uk/5173/",
  relayUrl: "https://preview.example.test/__relay/5173",
  sandbox: "",
  allow: "",
};

const lines = (count: number): LogLine[] =>
  Array.from({ length: count }, (_, id) => ({
    id,
    time: 0,
    kind: "output" as const,
    spans: [{ text: `行 ${id}` }],
  }));

/** 末尾までの残り（px）。 */
const remaining = (element: Element) =>
  element.scrollHeight - element.scrollTop - element.clientHeight;

const scrollToTop = (element: Element) =>
  act(async () => {
    element.scrollTop = 0;
    fireEvent.scroll(element);
  });

const record = (id: number, level: ConsoleRecord["level"]): ConsoleRecord => ({
  id: String(id),
  level,
  source: { kind: "process", name: "node" },
  time: 0,
  args: [],
});

/** コンソールの記録と、起動のコマンドの失敗と、件数を消す操作を、テストから起こせるセッション。 */
const setup = (overrides: Partial<NodeSession> = {}) => {
  const consoleEntries = createStore<readonly ConsoleRecord[]>([]);
  const consoleErrors = createStore(0);
  const startFailures = createStore(0);
  const errorClears = createStore(0);
  const log = createStore<readonly LogLine[]>([]);
  const running = (errors: typeof consoleErrors) =>
    Promise.resolve({
      kind: "running" as const,
      runtime: fakeRuntime({
        consoleEntries,
        consoleErrors: errors,
        ports: Object.assign(createStore([PORT]), { attachPreview: () => () => undefined }),
      }),
      log,
      terminal: fakeShellTerminal(),
    });
  const first = running(consoleErrors);
  const runtimeStore = createStore(first);
  const session = nodeSession({
    runtime: runtimeStore,
    startFailures,
    errorClears,
    ...overrides,
  });
  let ids = 0;
  const addError = () => consoleErrors.set(consoleErrors.getSnapshot() + 1);
  const emit = (level: ConsoleRecord["level"] = "error") =>
    act(async () => {
      if (level === "error") addError();
      consoleEntries.set([...consoleEntries.getSnapshot(), record(ids++, level)]);
    });
  return {
    session,
    emit,
    consoleEntries,
    log,
    /** 記録を store に入れる前に、error の直後の起動のコマンドの失敗を届ける。 */
    failAfterError: () =>
      act(async () => {
        addError();
        startFailures.set(startFailures.getSnapshot() + 1);
      }),
    /** 累計が errors の新しい実行環境に替える。 */
    replaceRuntime: (errors: number) =>
      act(async () => runtimeStore.set(running(createStore(errors)))),
    restoreRuntime: () => act(async () => runtimeStore.set(first)),
    failStart: () => act(async () => startFailures.set(startFailures.getSnapshot() + 1)),
    clear: () => act(async () => errorClears.set(errorClears.getSnapshot() + 1)),
  };
};

const open = async (session: NodeSession, options: { embedded?: boolean } = {}) => {
  await renderNode({ session, ...options });
  await waitFor(() => expect(queryById("panel-tabs")).not.toBeNull());
};

const errorsText = () => queryById("panel-errors")?.textContent;

describe("下の面を畳む", () => {
  it("畳むとタブの行だけになり、選択中の印と仕切りが無く、もう一度押すと元の高さに戻る", async () => {
    await open(setup().session);
    act(() => separator()?.focus());
    await press("{ArrowUp}");
    const before = byId("panel-tabs").getBoundingClientRect().height;

    await click(fold());

    expect({
      text: fold().textContent,
      expanded: fold().getAttribute("aria-expanded"),
      selected: selectedTabs(),
      separator: separator(),
      log: queryById("log")?.checkVisibility() ?? false,
      short: byId("panel-tabs").getBoundingClientRect().height < 48,
    }).toStrictEqual({
      text: "▲開く",
      expanded: "false",
      selected: [],
      separator: null,
      log: false,
      short: true,
    });

    await click(fold());

    expect(fold().textContent).toBe("▼畳む");
    expect(byId("panel-tabs").getBoundingClientRect().height).toBeCloseTo(before, 0);
  });

  it("畳んだ行のタブを押すと、そのタブの面が開く", async () => {
    await open(setup().session);
    await click(fold());

    await click(tab("ターミナル"));

    expect(fold().getAttribute("aria-expanded")).toBe("true");
    expect(tab("ターミナル").getAttribute("aria-selected")).toBe("true");
  });

  it.each([
    ["{ArrowRight}", "コンソール"],
    ["{ArrowLeft}", "ターミナル"],
    ["{End}", "ターミナル"],
    ["{Home}", "ログ"],
  ])("畳んだ行で %s を押すと、移った先の面が開く", async (key, name) => {
    await open(setup().session);
    await click(fold());
    act(() => tab("ログ").focus());

    await press(key);

    expect(fold().getAttribute("aria-expanded")).toBe("true");
    expect(tab(name).getAttribute("aria-selected")).toBe("true");
  });

  it("Tab で「畳む」に移り、Enter と Space で開閉しても、フォーカスが残る", async () => {
    await open(setup().session);
    act(() => tab("ログ").focus());
    await act(async () => userEvent.tab());
    expect(document.activeElement).toBe(fold());

    await press("{Enter}");
    expect([fold().getAttribute("aria-expanded"), document.activeElement]).toStrictEqual([
      "false",
      fold(),
    ]);
    await press(" ");
    expect([fold().getAttribute("aria-expanded"), document.activeElement]).toStrictEqual([
      "true",
      fold(),
    ]);
  });

  it("開き直すと、面が開いた状態で始まる", async () => {
    await open(setup().session);
    await click(fold());
    cleanup();

    await open(setup().session);

    expect(fold().getAttribute("aria-expanded")).toBe("true");
  });

  it("配置が替わって戻っても、畳んだままにする", async () => {
    await open(setup().session);
    await click(fold());

    await resize(390, 844);
    expect(queryById("panel-fold")).toBeNull();
    await resize(1280);

    await waitFor(() => expect(fold().getAttribute("aria-expanded")).toBe("false"));
  });

  it("「ログを見る」を押すと、面が開いてログが出る", async () => {
    await open(setup({ startup: createStore<Startup>({ kind: "install-failed" }) }).session);
    await click(fold());

    await openPanelAction("ログを見る");

    await waitFor(() => expect(byId("log").checkVisibility()).toBe(true));
    expect(fold().getAttribute("aria-expanded")).toBe("true");
  });

  it("記事の枠と、高さ 500px 未満の画面には、「畳む」を出さない", async () => {
    await open(setup().session, { embedded: true });
    expect(queryById("panel-fold")).toBeNull();
    cleanup();

    await act(async () => page.viewport(1280, 450));
    await renderNode({ session: setup().session });
    expect(queryById("panel-fold")).toBeNull();
  });

  it("幅 768px で、ファイルの一覧を最大にして件数が出ても、1 行のまま件数と「開く」が見える", async () => {
    await resize(768);
    const { session, emit } = setup({
      project: { ...nodeDefaultProject, database: true },
      database: fakeWorkerSqlDatabase(),
    });
    await renderNode({ session, sql: true });
    await waitFor(() => expect(queryById("panel-fold")).not.toBeNull());
    act(() => screen.getByRole("separator", { name: "ファイルのツリーの幅" }).focus());
    await press("{End}");
    await click(fold());
    await emit();

    const bar = byId("panel-tabs").getBoundingClientRect();
    const boxes = [byId("panel-errors"), fold(), tab("ログ")].map((node) =>
      node.getBoundingClientRect(),
    );
    expect(bar.height).toBeLessThan(48);
    for (const box of boxes) {
      expect(box.right).toBeLessThanOrEqual(bar.right + 0.5);
      expect(box.width).toBeGreaterThan(0);
    }
  });
});

describe("畳んでいる間のエラーの件数", () => {
  it("畳んだ後の error だけを数え、件数が増えるたびに通知を 1 回だけ替える", async () => {
    const { session, emit } = setup();
    await open(session);
    await emit();
    await click(fold());
    expect(errorsText()).toBeUndefined();
    const added: string[] = [];
    const observer = new MutationObserver((mutations) => {
      for (const node of mutations.flatMap((mutation) => [...mutation.addedNodes])) {
        if (node.textContent?.startsWith("エラー")) added.push(node.textContent);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const notices = () =>
      [...document.querySelectorAll("output > span")]
        .map((node) => node.textContent ?? "")
        .filter((text) => text.startsWith("エラー"));

    await emit("log");
    await emit();
    expect([errorsText(), notices()]).toStrictEqual(["✕エラー 1 件", ["エラー 1 件"]]);
    await emit();
    expect([errorsText(), notices()]).toStrictEqual(["✕エラー 2 件", ["エラー 2 件"]]);
    observer.disconnect();

    expect(added).toStrictEqual(["エラー 1 件", "エラー 2 件"]);
    expect(fold().getAttribute("aria-expanded")).toBe("false");
    expect(tab(/コンソール/u).textContent).toBe("コンソール（4）");
  });

  it("起動し直した実行環境は、購読の前に受け付けた error も数える", async () => {
    const { session, emit, replaceRuntime } = setup();
    await open(session);
    await click(fold());
    await emit();

    await replaceRuntime(2);

    await waitFor(() => expect(errorsText()).toBe("✕エラー 3 件"));
  });

  it("同じ実行環境の累計を購読し直しても、数え直さない", async () => {
    const { session, emit, replaceRuntime, restoreRuntime } = setup();
    await open(session);
    await click(fold());
    await emit();

    await replaceRuntime(0);
    await restoreRuntime();
    await emit();

    await waitFor(() => expect(errorsText()).toBe("✕エラー 2 件"));
  });

  it("記録を入れる前に、error の直後に起動のコマンドが失敗すると、件数は「ログ」を開く", async () => {
    const { session, failAfterError } = setup();
    await open(session);
    await click(tab("ターミナル"));
    await click(fold());

    await failAfterError();
    expect(errorsText()).toBe("✕エラー 2 件");
    await click(byId("panel-errors"));

    expect(tab(/^ログ/u).getAttribute("aria-selected")).toBe("true");
  });

  it.each([
    ["起動のコマンドの失敗だけ", ["start"], "ログ"],
    ["失敗の後の error", ["start", "console"], "コンソール"],
    ["error の後の失敗", ["console", "start"], "ログ"],
  ])(
    "%s の件数を押すと、最後のエラーの面を開き、タブにフォーカスを置く",
    async (_, events, name) => {
      const { session, emit, failStart } = setup();
      await open(session);
      await click(tab("ターミナル"));
      await click(fold());
      for (const event of events) await (event === "start" ? failStart() : emit());
      expect(errorsText()).toBe(`✕エラー ${events.length} 件`);

      await click(byId("panel-errors"));

      const opened = tab(new RegExp(`^${name}`, "u"));
      expect({
        expanded: fold().getAttribute("aria-expanded"),
        selected: opened.getAttribute("aria-selected"),
        focused: document.activeElement === opened,
        errors: queryById("panel-errors"),
      }).toStrictEqual({ expanded: "true", selected: "true", focused: true, errors: null });
    },
  );

  it.each(["開いて畳み直す", "件数を消す操作"])("%sと、件数が消える", async (how) => {
    const { session, emit, clear } = setup();
    await open(session);
    await click(fold());
    await emit();

    if (how === "件数を消す操作") await clear();
    else {
      await click(fold());
      await click(fold());
    }

    expect([queryById("panel-errors"), fold().getAttribute("aria-expanded")]).toStrictEqual([
      null,
      "false",
    ]);
  });

  const PANES = [
    { name: "ログ", rows: () => screen.getByRole("log") },
    { name: "コンソール", rows: () => screen.getByRole("region", { name: "ログの行" }) },
  ];

  it.each(PANES)(
    "上へ戻していた$nameは、件数を押すといちばん新しい行が出る",
    async ({ name, rows }) => {
      const { session, emit, failStart, log, consoleEntries } = setup();
      await open(session);
      await act(async () => {
        log.set(lines(200));
        consoleEntries.set(Array.from({ length: 200 }, (_, id) => record(1000 + id, "log")));
      });
      await click(tab(new RegExp(`^${name}`, "u")));
      await waitFor(() => expect(remaining(rows())).toBeLessThan(2));
      await scrollToTop(rows());
      await click(fold());
      await act(async () => {
        log.set(lines(230));
      });
      await (name === "ログ" ? failStart() : emit());

      await click(byId("panel-errors"));

      await waitFor(() => expect(remaining(rows())).toBeLessThan(2));
      expect(rows().scrollTop).toBeGreaterThan(0);
    },
  );

  it.each(PANES)("上へ戻していた$nameは、タブを押して開くと位置を保つ", async ({ name, rows }) => {
    const { session, log, consoleEntries } = setup();
    await open(session);
    await act(async () => {
      log.set(lines(200));
      consoleEntries.set(Array.from({ length: 200 }, (_, id) => record(1000 + id, "log")));
    });
    await click(tab(new RegExp(`^${name}`, "u")));
    await waitFor(() => expect(remaining(rows())).toBeLessThan(2));
    await scrollToTop(rows());
    await click(fold());

    await click(tab(new RegExp(`^${name}`, "u")));

    await waitFor(() => expect(rows().checkVisibility()).toBe(true));
    expect(rows().scrollTop).toBe(0);
  });

  it("実行環境を替えている間の、前の実行環境のエラーは数えない", async () => {
    const replacing = createStore(true);
    const { session, emit, failStart } = setup({ replacing });
    await open(session);
    await click(fold());
    await emit();
    await failStart();
    expect(queryById("panel-errors")).toBeNull();

    act(() => replacing.set(false));
    await emit();

    expect(errorsText()).toBe("✕エラー 1 件");
  });

  it("プレビューの iframe の知らせを、セッションに伝える", async () => {
    const markScreenShown = vi.fn();
    const { session } = setup({ markScreenShown });
    await open(session);
    const frame = await screen.findByTitle<HTMLIFrameElement>("5173 番のプレビュー");

    await act(async () => {
      fireEvent.load(frame);
    });
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          source: frame.contentWindow,
          origin: "https://preview.example.test",
          data: { type: "preview:loaded" },
        }),
      );
    });

    expect(markScreenShown).toHaveBeenCalled();
  });

  it("開いている間と、狭い配置の間のエラーは数えず、前の件数は残す", async () => {
    const { session, emit, failStart } = setup();
    await open(session);
    await emit();
    await click(fold());
    await emit();

    await resize(390, 844);
    await emit();
    await failStart();
    await resize(1280);

    await waitFor(() => expect(errorsText()).toBe("✕エラー 1 件"));
    await emit();
    expect(errorsText()).toBe("✕エラー 2 件");
  });
});
