// @vitest-environment jsdom
import { ToastProvider, ToastViewport } from "@fukuemon/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  NoticeCenterBridge,
  type NoticeCenterHandle,
} from "../../shared/notices/NoticeCenterBridge";
import { dispatchArticleCommand } from "../../shared/lib/article-commands";
import { createStore } from "../../shared/store/store";
import { fakeSqlSession } from "./fake-session.adapter";
import type { SqlSession } from "./session.adapter";
import { SqlOnlyView } from "./SqlOnlyView.container";

const center: NoticeCenterHandle = { open: () => {}, close: () => {} };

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

describe("記事からの操作", () => {
  it("save は保存を、run は入力欄の SQL の実行を呼ぶ", async () => {
    const save = vi.fn(async () => "saved" as const);
    const execute = vi.fn(async () => ({ results: [], ms: 0 }));
    await open(session({ save, execute, query: createStore("select 3;") }));
    await act(async () => dispatchArticleCommand({ type: "save", version: 1 }));
    await act(async () => dispatchArticleCommand({ type: "run", version: 1 }));
    expect([save.mock.calls.length, execute.mock.calls]).toStrictEqual([1, [["select 3;"]]]);
  });

  it("prepare-switch は switch-result を親へ返す", async () => {
    const postMessage = vi.spyOn(window.parent, "postMessage").mockImplementation(() => {});
    await open(session());
    await act(async () =>
      dispatchArticleCommand({ type: "prepare-switch", version: 1, requestId: "7" }),
    );
    expect(postMessage.mock.calls.map(([message]): unknown => message)).toStrictEqual([
      { type: "switch-result", version: 1, requestId: "7", result: "ready" },
    ]);
  });
});
