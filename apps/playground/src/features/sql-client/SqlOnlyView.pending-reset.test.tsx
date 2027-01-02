// @vitest-environment jsdom
import { ToastProvider, ToastViewport } from "@fukuemon/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  NoticeCenterBridge,
  type NoticeCenterHandle,
} from "../../shared/notices/NoticeCenterBridge";
import { articleLink } from "../../infrastructure/article-link/article-connection";
import { postgresqlSample as SAMPLE } from "../../domain/samples/samples";
import { createPendingReset, resetNeedsConfirm } from "../../shared/store/pending-reset";
import { createStore } from "../../shared/store/store";
import type { WorkerSqlDatabase } from "@fukuemon/sql-runtime/worker";
import { fakeSqlSession } from "./fake-session.adapter";
import { createSqlSession, type SqlSession } from "./session.adapter";
import { SqlOnlyView } from "./SqlOnlyView.container";

const center: NoticeCenterHandle = { open: () => {}, close: () => {} };

const OTHER_SAMPLE_ID = "hono";

const SQL_PROJECT = {
  tool: "sql",
  version: "v1",
  files: { "query.sql": "select 1;" },
  open: "query.sql",
  initialSql: "",
} as const;

const fakeDatabase: WorkerSqlDatabase = {
  status: createStore({ kind: "ready" }),
  phase: createStore({ kind: "idle" }),
  load: async () => undefined,
  run: async () => ({ results: [], ms: 0 }),
  exchange: async () => ({ message: new Uint8Array() }),
  close: () => undefined,
  claim: async () => undefined,
  claimed: () => true,
  takeOver: async () => true,
  onClaim: () => undefined,
  probe: async () => undefined,
  clear: async () => undefined,
};

const open = async (session: SqlSession) => {
  await act(async () => {
    render(
      <ToastProvider>
        <NoticeCenterBridge onHandle={(handle) => Object.assign(center, handle)} />
        <SqlOnlyView embedded nodeDatabase={false} projectName="SQL" session={session} />
        <ToastViewport testIds={{ toast: "toast", undo: "undo" }} />
      </ToastProvider>,
    );
  });
};

const session = (overrides: Partial<SqlSession> = {}) =>
  fakeSqlSession({ hasSaved: createStore(true), ...overrides });

const press = (id: string) => act(async () => fireEvent.click(screen.getByTestId(id)));
const advance = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
const commits = (value: SqlSession) => value.pendingReset.commits.getSnapshot();
const state = (value: SqlSession) => value.pendingReset.state.getSnapshot();
const toastText = () => screen.queryByTestId("toast")?.textContent ?? "";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  // constraint: jsdom は <dialog> の showModal と close を持たないので、open の属性だけを替える
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    },
    close(this: HTMLDialogElement) {
      this.removeAttribute("open");
    },
  });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("SqlOnlyView の確定待ち", () => {
  it("DB を書き換えていなければ「取り消す」を出し、取り消すと何も確定しない", async () => {
    const value = session();
    await open(value);
    await press("playground-code-reset");
    expect(toastText()).toContain("初期の状態に戻しました");
    expect(screen.getByTestId("playground-code-reset").getAttribute("aria-disabled")).toBe("true");
    await press("undo");
    await advance(10_000);
    expect([state(value), commits(value)]).toStrictEqual(["none", 0]);
  });

  it("5 秒の経過で 1 回だけ確定する", async () => {
    const value = session();
    await open(value);
    await press("playground-code-reset");
    await advance(4_900);
    expect(commits(value)).toBe(0);
    await advance(10_000);
    expect([state(value), commits(value)]).toStrictEqual(["none", 1]);
  });

  it.each(["databaseWritten", "inTransaction"] as const)(
    "%s のときは、確定待ちにせず確認のダイアログを出す",
    async (key) => {
      const value = session({ [key]: createStore(true) });
      await open(value);
      await press("playground-code-reset");
      expect(screen.getByTestId("playground-code-reset-dialog").hasAttribute("open")).toBe(true);
      expect(state(value)).toBe("none");
      expect(screen.queryByTestId("undo")).toBeNull();
    },
  );

  it("「取り消す」にフォーカスがある間は、5 秒を超えても確定しない", async () => {
    const value = session();
    await open(value);
    await press("playground-code-reset");
    act(() => screen.getByTestId("undo").focus());
    await advance(10_000);
    expect([state(value), commits(value)]).toStrictEqual(["pending", 0]);
  });

  it("「お知らせ」の面を開いている間は確定せず、閉じると「取り消す」を押せる", async () => {
    const value = session();
    await open(value);
    await press("playground-code-reset");
    act(() => center.open());
    await advance(10_000);
    expect([state(value), commits(value)]).toStrictEqual(["pending", 0]);
    act(() => center.close());
    await press("undo");
    expect([state(value), commits(value)]).toStrictEqual(["none", 0]);
  });

  it("確定待ちの間の保存の失敗は、「取り消す」が消えた後に Toast で出る", async () => {
    const saveFailed = createStore(false);
    const value = session({ saveFailed });
    await open(value);
    await press("playground-code-reset");
    await act(async () => saveFailed.set(true));
    expect(toastText()).not.toContain("保存できませんでした");
    await advance(6_000);
    expect(toastText()).toContain("保存できませんでした");
  });
});

/** 確定を release まで終わらせない確定待ち。 */
const gatedReset = () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  return {
    pendingReset: {
      ...createPendingReset({ isDirty: () => false, apply: () => gate }),
      sqlQuery: createStore(undefined),
    },
    release: () => act(async () => release()),
  };
};

const RESETTING_TITLE = "初期の状態に戻しています";
const pressSaveKey = () =>
  act(async () => fireEvent.keyDown(document.body, { key: "s", metaKey: true, ctrlKey: true }));

describe("確定の途中の操作", () => {
  it.each([
    ["保存のショートカット", pressSaveKey],
    ["実行", () => act(async () => articleLink.receive({ type: "run", version: 1 }))],
  ])("%sは知らせを出し、戻し終えたら消す", async (_, operate) => {
    const { pendingReset, release } = gatedReset();
    const value = session({
      pendingReset,
      query: createStore("select 1;"),
      save: async () => ((await pendingReset.commit()) ? "saved" : "failed"),
    });
    await open(value);
    await press("playground-code-reset");
    await advance(5_000);
    expect(state(value)).toBe("committing");
    expect(toastText()).not.toContain(RESETTING_TITLE);

    await operate();

    expect(toastText()).toContain(RESETTING_TITLE);
    expect(toastText()).toContain("終わってから、もう一度操作してください。");
    await release();
    expect(toastText()).not.toContain(RESETTING_TITLE);
  });

  it("確定を始めた操作には、知らせを出さない", async () => {
    const { pendingReset } = gatedReset();
    const value = session({
      pendingReset,
      save: async () => ((await pendingReset.commit()) ? "saved" : "failed"),
    });
    await open(value);
    await press("playground-code-reset");

    await pressSaveKey();

    expect(state(value)).toBe("committing");
    expect(toastText()).not.toContain(RESETTING_TITLE);
  });

  it("サンプルの切り替えは、知らせを出して切り替えない", async () => {
    const { pendingReset, release } = gatedReset();
    const value = session({ pendingReset });
    const assign = vi.fn();
    vi.stubGlobal("location", { assign });
    await act(async () => {
      render(
        <ToastProvider>
          <SqlOnlyView
            embedded={false}
            nodeDatabase={false}
            projectName="SQL"
            sample={SAMPLE}
            session={value}
          />
          <ToastViewport testIds={{ toast: "toast", undo: "undo" }} />
        </ToastProvider>,
      );
    });
    await press("playground-code-menu");
    await press("playground-code-menu-reset");
    await advance(5_000);

    await press("playground-code-sample-menu");
    await press(`playground-code-sample-item-${OTHER_SAMPLE_ID}`);

    expect(toastText()).toContain(RESETTING_TITLE);
    expect(assign).not.toHaveBeenCalled();
    await release();
    expect(toastText()).not.toContain(RESETTING_TITLE);
  });
});

describe("確定した後の画面", () => {
  const removingSession = () => {
    const hasSaved = createStore(true);
    return fakeSqlSession({
      hasSaved,
      pendingReset: {
        ...createPendingReset({ isDirty: () => false, apply: async () => hasSaved.set(false) }),
        sqlQuery: createStore(undefined),
      },
    });
  };

  it("戻すボタンにフォーカスがあるまま確定すると、「SQL を実行」へ移す", async () => {
    await open(removingSession());
    const reset = screen.getByTestId("playground-code-reset");
    act(() => reset.focus());
    await press("playground-code-reset");

    await advance(4_900);
    expect(document.activeElement).toBe(reset);
    await advance(100);

    expect(screen.queryByTestId("playground-code-reset")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "SQL を実行" }));
  });

  it("枠の外にフォーカスがあるまま確定すると、移さない", async () => {
    await open(removingSession());
    const reset = screen.getByTestId("playground-code-reset");
    act(() => reset.focus());
    await press("playground-code-reset");
    const hasFocus = vi.spyOn(document, "hasFocus").mockReturnValue(false);

    await advance(5_000);

    expect(screen.queryByTestId("playground-code-reset")).toBeNull();
    expect(document.activeElement).toBe(document.body);
    hasFocus.mockRestore();
  });

  it("戻すボタンの外にフォーカスがあるまま確定しても、移さない", async () => {
    await open(removingSession());
    await press("playground-code-reset");

    await advance(5_000);

    expect(document.activeElement).toBe(document.body);
  });

  it("保存した SQL を消せなかったときは、前の表示に戻して知らせる", async () => {
    const value = createSqlSession(SQL_PROJECT, () => fakeDatabase, {
      saved: { kind: "saved", record: { sql: "select 7;", version: "v1", savedAt: 1 } },
      storage: {
        load: async () => ({ kind: "empty" }),
        save: async () => undefined,
        clear: async () => {
          throw new Error("消せない");
        },
      },
    });
    await open(value);
    await press("playground-code-reset");

    await advance(5_000);

    expect(toastText()).toContain("初期の状態に戻せませんでした");
    expect(document.querySelector(".cm-content")?.textContent).toBe("select 7;");
    expect([state(value), commits(value)]).toStrictEqual(["none", 0]);
  });
});

describe("記事からの操作", () => {
  it("save は保存を、run は入力欄の SQL の実行を呼ぶ", async () => {
    const save = vi.fn(async () => "saved" as const);
    const execute = vi.fn(async () => ({ results: [], ms: 0 }));
    await open(session({ save, execute, query: createStore("select 3;") }));
    await act(async () => articleLink.receive({ type: "save", version: 1 }));
    await act(async () => articleLink.receive({ type: "run", version: 1 }));
    expect([save.mock.calls.length, execute.mock.calls]).toStrictEqual([1, [["select 3;"]]]);
  });

  it("prepare-switch は switch-result を親へ返す", async () => {
    const postMessage = vi.spyOn(window.parent, "postMessage").mockImplementation(() => {});
    await open(session());
    await act(async () =>
      articleLink.receive({ type: "prepare-switch", version: 1, requestId: "7" }),
    );
    expect(postMessage.mock.calls.map(([message]): unknown => message)).toStrictEqual([
      { type: "switch-result", version: 1, requestId: "7", result: "ready" },
    ]);
  });
});

describe("SqlOnlyView の確認を開いた後に、別のタブが保存したとき", () => {
  it("閉じずに文を足して、もう一度確認した後だけ、別のタブの変更を捨てて戻す", async () => {
    const otherTabSaved = createStore(false);
    const reset = vi.fn(async (options?: { discardOtherTabs?: boolean }) => {
      if (options?.discardOtherTabs) return;
      otherTabSaved.set(true);
      throw resetNeedsConfirm;
    });
    await open(session({ databaseWritten: createStore(true), otherTabSaved, reset }));
    await press("playground-code-reset");
    const dialog = () => screen.getByTestId("playground-code-reset-dialog");

    await press("playground-code-reset-dialog-submit");
    expect(dialog().hasAttribute("open")).toBe(true);
    expect(dialog().textContent).toContain("別のタブで保存した変更も消えます。");

    const enter = (repeat: boolean) =>
      fireEvent.keyDown(screen.getByTestId("playground-code-reset-dialog-submit"), {
        key: "Enter",
        repeat,
      });
    expect([enter(true), enter(false)]).toStrictEqual([false, true]);
    // constraint: detail が 2 の click は、ダブルクリックの 2 回目の押下である
    await act(async () =>
      fireEvent.click(screen.getByTestId("playground-code-reset-dialog-submit"), { detail: 2 }),
    );
    expect([dialog().hasAttribute("open"), reset.mock.calls.length]).toStrictEqual([true, 1]);

    await act(async () =>
      fireEvent.click(screen.getByTestId("playground-code-reset-dialog-submit"), { detail: 1 }),
    );
    expect(dialog().hasAttribute("open")).toBe(false);
    expect(reset.mock.calls).toStrictEqual([[{}], [{ discardOtherTabs: true }]]);
  });
});
