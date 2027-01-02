// @vitest-environment jsdom
import { NoticePanel, ToastProvider, ToastViewport } from "@fukuemon/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  NoticeCenterBridge,
  type NoticeCenterHandle,
} from "../../../shared/notices/NoticeCenterBridge";
import { createStore } from "../../../shared/store/store";
import { articleLink } from "../../../infrastructure/article-link/article-connection";
import { nodeDefaultProject } from "../../../domain/project/defaults";
import { nodeHttpSample } from "../../../domain/samples/samples";
import { resetNeedsConfirm } from "../../../shared/store/pending-reset";
import { RESET_DIALOG_TEST_IDS } from "../../../shared/page-header/test-ids";
import { fakeNodeSession } from "../session/fake-session.adapter";
import { FAILED_EDITS_TITLE } from "../session/messages.logic";
import { createNodePendingReset } from "../session/pending-reset.adapter";
import { createDraftFiles } from "../session/save/draft-files.adapter";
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
        <NoticePanel testIds={{ panel: "panel" }} />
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

  it("4.9 秒では戻さず、5 秒の経過で 1 回だけ戻す", async () => {
    const { reset, session } = node();
    await open(session);
    await startReset();
    await advance(4_900);
    expect(reset).not.toHaveBeenCalled();
    await advance(10_000);
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("戻せなかったときは、前の表示に戻して知らせる", async () => {
    const reset = vi.fn(async () => {
      throw new Error("消せない");
    });
    const session = fakeNodeSession({ hasSaved: createStore(true), reset });
    await open(session);
    await startReset();
    await advance(5_000);
    expect(screen.getByTestId("toast").textContent).toContain("初期の状態に戻せませんでした");
    expect(session.pendingReset.state.getSnapshot()).toBe("none");
    expect(session.pendingReset.files.getSnapshot()).toBeUndefined();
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

  it("確認のダイアログから戻すと、当てられなかった書き換えのパスを空にする", async () => {
    const { session } = node({ databaseWritten: createStore(true) });
    await open(session);
    await act(async () => session.pendingReset.failedPaths.set(["a.js"]));
    await startReset();

    await press(RESET_DIALOG_TEST_IDS.confirm);

    expect(session.pendingReset.failedPaths.getSnapshot()).toStrictEqual([]);
  });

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

describe("確定の途中の操作", () => {
  const RESETTING_TITLE = "初期の状態に戻しています";
  const toasts = () => screen.queryByTestId("toast")?.textContent ?? "";
  /** 戻し終えるのを release まで待たせる画面。save は、実際の画面と同じく確定できないときは失敗する。 */
  const committing = (overrides: Partial<NodeSession> = {}) => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const reset = vi.fn(() => gate);
    const session: NodeSession = fakeNodeSession({
      hasSaved: createStore(true),
      sample: nodeHttpSample,
      reset,
      save: async () => ({
        result: (await session.pendingReset.commit()) ? "saved" : "failed",
        reruns: false,
      }),
      run: async () => void (await session.pendingReset.commit()),
      restart: async () => void (await session.pendingReset.commit()),
      ...overrides,
    });
    return { session, release: () => act(async () => release()) };
  };
  const pressSaveKey = () =>
    act(async () => fireEvent.keyDown(document.body, { key: "s", metaKey: true, ctrlKey: true }));
  const pressRunKey = () =>
    act(async () =>
      fireEvent.keyDown(document.body, { key: "Enter", metaKey: true, ctrlKey: true }),
    );
  const pressRun = () => press("playground-code-run");
  const pressRestart = async () => {
    await press("playground-code-menu");
    await press("playground-code-menu-restart");
  };

  it.each([
    ["保存のショートカット", pressSaveKey],
    [
      "保存のメニュー",
      async () => {
        await press("playground-code-menu");
        await press("playground-code-menu-save");
      },
    ],
    [
      "サンプルの切り替え",
      async () => {
        await press("playground-code-sample-menu");
        await press("playground-code-sample-item-hono");
      },
    ],
    ["実行のボタン", pressRun],
    ["実行のショートカット", pressRunKey],
    ["実行環境の再起動", pressRestart],
  ])("%sは知らせを出し、戻し終えたら消す", async (_, operate) => {
    const { session, release } = committing();
    await open(session);
    await startReset();
    await advance(5_000);
    expect(session.pendingReset.state.getSnapshot()).toBe("committing");
    expect(toasts()).not.toContain(RESETTING_TITLE);

    await operate();

    expect(toasts()).toContain(RESETTING_TITLE);
    expect(toasts()).toContain("終わってから、もう一度操作してください。");
    await release();
    expect(toasts()).not.toContain(RESETTING_TITLE);
  });

  it("当てられなかった知らせを出した後、戻している途中の知らせを履歴に残さない", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const target = createDraftFiles(nodeDefaultProject.files);
    const pendingReset = createNodePendingReset({
      initialFiles: nodeDefaultProject.files,
      isDirty: () => false,
      reset: () => gate,
      discard: async () => undefined,
      currentFiles: async () => ({
        ...target.files,
        write: async () => {
          throw new Error("当てられない");
        },
      }),
      applySql: () => undefined,
    });
    const session: NodeSession = fakeNodeSession({
      hasSaved: createStore(true),
      pendingReset,
      save: async () => ({
        result: (await pendingReset.commit()) ? "saved" : "failed",
        reruns: false,
      }),
    });
    await open(session);
    await startReset();
    await act(async () => pendingReset.files.getSnapshot()?.write("a.js", "1"));
    await pressSaveKey();
    expect(toasts()).toContain(RESETTING_TITLE);

    // constraint: act の中で解くと描画がまとまり、知らせの出る順が実際の画面と変わる
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
    release();
    await vi.waitFor(() => expect(toasts()).toContain(FAILED_EDITS_TITLE));
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    act(() => center.open());

    expect(screen.getByTestId("panel").textContent).not.toContain(RESETTING_TITLE);
  });

  it.each([
    ["実行のショートカット", pressRunKey],
    ["記事の run", () => act(async () => articleLink.receive({ type: "run", version: 1 }))],
  ])("起動し直しの間の%sも、知らせを出して実行しない", async (_, operate) => {
    const run = vi.fn(async () => undefined);
    const { session } = committing({ busy: createStore(true), run });
    await open(session);
    // constraint: busy の間はメニューから戻せないので、確定待ちを直接始める
    await act(async () => session.pendingReset.start());
    await advance(5_000);

    await operate();

    expect(toasts()).toContain(RESETTING_TITLE);
    expect(run).not.toHaveBeenCalled();
  });

  it.each([
    ["保存のショートカット", pressSaveKey],
    ["実行のボタン", pressRun],
    ["実行のショートカット", pressRunKey],
    ["実行環境の再起動", pressRestart],
  ])("%sで確定を始めたときは、知らせを出さない", async (_, operate) => {
    const { session } = committing();
    await open(session);
    await startReset();

    await operate();

    expect(session.pendingReset.state.getSnapshot()).toBe("committing");
    expect(toasts()).not.toContain(RESETTING_TITLE);
  });

  it("確定待ちの間のサンプルの切り替えで移った画面に bfcache から戻ると、読み込み直す", async () => {
    const assign = vi.fn();
    const reload = vi.fn();
    vi.stubGlobal("location", { assign, reload, search: "" });
    const session = fakeNodeSession({ hasSaved: createStore(true), sample: nodeHttpSample });
    await open(session);
    await startReset();
    await press("playground-code-sample-menu");
    await press("playground-code-sample-item-hono");
    expect(assign).toHaveBeenCalledTimes(1);

    await act(async () => {
      window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    });

    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe("記事からの操作", () => {
  it("save は、枠の保存を呼んで結果を知らせる", async () => {
    const save = vi.fn(async () => ({ result: "saved" as const, reruns: true }));
    const { session } = node({ save });
    await open(session);
    await act(async () => articleLink.receive({ type: "save", version: 1 }));
    expect(save).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("toast").textContent).toContain("保存しました。実行し直します");
  });

  it("run は、枠の実行を呼ぶ", async () => {
    const run = vi.fn(async () => undefined);
    const { session } = node({ run });
    await open(session);
    await act(async () => articleLink.receive({ type: "run", version: 1 }));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("run は、「実行」を押せない間は何もしない", async () => {
    const run = vi.fn(async () => undefined);
    const { session } = node({ run, busy: createStore(true) });
    await open(session);
    await act(async () => articleLink.receive({ type: "run", version: 1 }));
    expect(run).not.toHaveBeenCalled();
  });

  it("prepare-switch は、保存して switch-result を親へ返す", async () => {
    const postMessage = vi.spyOn(window.parent, "postMessage").mockImplementation(() => {});
    const { session } = node();
    await open(session);
    await act(async () =>
      articleLink.receive({ type: "prepare-switch", version: 1, requestId: "7" }),
    );
    expect(postMessage.mock.calls).toStrictEqual([
      [
        { type: "switch-result", version: 1, requestId: "7", result: "ready" },
        "https://fukuemon.dev",
      ],
    ]);
  });
});

describe("Toolbar の確認を開いた後に、別のタブが保存したとき", () => {
  it("閉じずに文を足して、もう一度確認した後だけ、別のタブの変更を捨てて戻す", async () => {
    const otherTabSaved = createStore(false);
    const reset = vi.fn(async (options?: { discardOtherTabs?: boolean }) => {
      if (options?.discardOtherTabs) return;
      otherTabSaved.set(true);
      throw resetNeedsConfirm;
    });
    await open(node({ databaseWritten: createStore(true), otherTabSaved, reset }).session);
    await startReset();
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
