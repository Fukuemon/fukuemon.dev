// @vitest-environment jsdom
import { ToastProvider, ToastViewport } from "@fukuemon/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  NoticeCenterBridge,
  type NoticeCenterHandle,
} from "../../../shared/notices/NoticeCenterBridge";
import { createStore } from "../../../shared/store/store";
import { dispatchArticleCommand } from "../../../shared/lib/article-commands";
import { fakeNodeSession } from "../session/fake-session.adapter";
import type { NodeSession } from "../session/session.adapter";
import type { Startup } from "../session/session-state.logic";
import { ProjectSaveProvider } from "../state/useProjectSave";
import { Toolbar } from "./Toolbar.container";

const center: NoticeCenterHandle = { open: () => {}, close: () => {} };

const open = async (session: NodeSession) => {
  await act(async () => {
    render(
      <ToastProvider>
        <NoticeCenterBridge onHandle={(handle) => Object.assign(center, handle)} />
        <ProjectSaveProvider embedded={false} session={session}>
          <Toolbar
            embedded={false}
            narrow={false}
            onShowKeys={() => undefined}
            onShowLog={() => undefined}
            session={session}
            shortcutsRef={{ current: {} }}
          />
        </ProjectSaveProvider>
        <ToastViewport testIds={{ toast: "toast", undo: "undo" }} />
      </ToastProvider>,
    );
  });
};

const node = (overrides: Partial<NodeSession> = {}) => {
  const reset = vi.fn(async () => undefined);
  const session = fakeNodeSession({
    hasSaved: createStore(true),
    startup: createStore<Startup>({ kind: "started" }),
    reset,
    ...overrides,
  });
  return { reset, session };
};

const press = (id: string) => act(async () => fireEvent.click(screen.getByTestId(id)));
const startReset = async () => {
  await press("playground-code-menu");
  await press("playground-code-menu-reset");
};
const advance = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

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

describe("Toolbar の確定待ち", () => {
  it("DB を書き換えていなければ「取り消す」を出し、取り消すと起動し直さない", async () => {
    const { reset, session } = node();
    await open(session);
    await startReset();
    expect(screen.getByTestId("toast").textContent).toContain("初期の状態に戻しました");
    await press("undo");
    await advance(10_000);
    expect([session.pendingReset.state.getSnapshot(), reset.mock.calls.length]).toStrictEqual([
      "none",
      0,
    ]);
  });

  it("5 秒の経過で 1 回だけ戻す", async () => {
    const { reset, session } = node();
    await open(session);
    await startReset();
    await advance(10_000);
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it.each(["databaseWritten", "inTransaction"] as const)(
    "%s のときは、確定待ちにせず確認のダイアログを出す",
    async (key) => {
      const { reset, session } = node({ [key]: createStore(true) });
      await open(session);
      await startReset();
      expect(screen.getByTestId("playground-code-reset-dialog").hasAttribute("open")).toBe(true);
      expect(session.pendingReset.state.getSnapshot()).toBe("none");
      expect(reset).not.toHaveBeenCalled();
    },
  );

  it("「取り消す」にフォーカスがある間は、5 秒を超えても戻さない", async () => {
    const { reset, session } = node();
    await open(session);
    await startReset();
    act(() => screen.getByTestId("undo").focus());
    await advance(10_000);
    expect(reset).not.toHaveBeenCalled();
  });

  it("「お知らせ」の面を開いている間は戻さず、閉じると「取り消す」を押せる", async () => {
    const { reset, session } = node();
    await open(session);
    await startReset();
    act(() => center.open());
    await advance(10_000);
    expect(reset).not.toHaveBeenCalled();
    act(() => center.close());
    await press("undo");
    expect(session.pendingReset.state.getSnapshot()).toBe("none");
  });

  it("確定待ちの間の保存の失敗は、「取り消す」が消えた後に Toast で出る", async () => {
    const saveFailed = createStore(false);
    const { session } = node({ saveFailed });
    await open(session);
    await startReset();
    await act(async () => saveFailed.set(true));
    expect(screen.getByTestId("toast").textContent).not.toContain("保存できませんでした");
    await advance(6_000);
    expect(screen.getByTestId("toast").textContent).toContain("保存できませんでした");
  });
});

describe("記事からの操作", () => {
  it("save は、枠の保存を呼んで結果を知らせる", async () => {
    const save = vi.fn(async () => ({ result: "saved" as const, reruns: true }));
    const { session } = node({ save });
    await open(session);
    await act(async () => dispatchArticleCommand({ type: "save", version: 1 }));
    expect(save).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("toast").textContent).toContain("保存しました。実行し直します");
  });

  it("run は、枠の実行を呼ぶ", async () => {
    const run = vi.fn(async () => undefined);
    const { session } = node({ run });
    await open(session);
    await act(async () => dispatchArticleCommand({ type: "run", version: 1 }));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("run は、「実行」を押せない間は何もしない", async () => {
    const run = vi.fn(async () => undefined);
    const { session } = node({ run, busy: createStore(true) });
    await open(session);
    await act(async () => dispatchArticleCommand({ type: "run", version: 1 }));
    expect(run).not.toHaveBeenCalled();
  });

  it("prepare-switch は、保存して switch-result を親へ返す", async () => {
    const postMessage = vi.spyOn(window.parent, "postMessage").mockImplementation(() => {});
    const { session } = node();
    await open(session);
    await act(async () =>
      dispatchArticleCommand({ type: "prepare-switch", version: 1, requestId: "7" }),
    );
    expect(postMessage.mock.calls).toStrictEqual([
      [
        { type: "switch-result", version: 1, requestId: "7", result: "ready" },
        "https://fukuemon.dev",
      ],
    ]);
  });
});
