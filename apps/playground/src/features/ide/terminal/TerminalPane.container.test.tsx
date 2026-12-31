// @vitest-environment jsdom
import { ToastProvider } from "@fukuemon/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { nodeDefaultProject } from "../../../domain/project/defaults";
import { createStore } from "../../../shared/store/store";
import { fakeShellTerminal } from "../session/fake-session.adapter";
import { createNodePendingReset } from "../session/pending-reset.adapter";
import type { Startup, WorkspaceState } from "../session/session-state.logic";
import { RuntimeContext } from "../state/useRuntimeContext";
import { TerminalPane, terminalFallback } from "./TerminalPane.container";

const { terminals } = vi.hoisted((): { terminals: ((data: string) => void)[] } => ({
  terminals: [],
}));

vi.mock("@xterm/xterm/css/xterm.css", () => ({}));
vi.mock("@xterm/addon-fit", () => ({
  /** 何もしないアドオンの代わり。`new` で作られるので、function にする。 */
  FitAddon: function () {
    return {};
  },
}));
vi.mock("@xterm/xterm", () => ({
  /** xterm.js の端末の代わり。入力の購読を terminals に残す。`new` で作られるので、function にする。 */
  Terminal: function () {
    return {
      options: {},
      cols: 80,
      rows: 24,
      modes: { applicationCursorKeysMode: false, bracketedPasteMode: false },
      loadAddon() {},
      open() {},
      focus() {},
      scrollToBottom() {},
      dispose() {},
      attachCustomKeyEventHandler() {},
      write(_data: string, callback?: () => void) {
        callback?.();
      },
      onData(listener: (data: string) => void) {
        terminals.push(listener);
        return { dispose: () => {} };
      },
    };
  },
}));

beforeEach(() => {
  terminals.length = 0;
  vi.stubGlobal("ResizeObserver", function () {
    return { observe() {}, disconnect() {} };
  });
  vi.stubGlobal("navigator", { clipboard: { readText: async () => "npx create-vite\n" } });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const show = async ({
  dirty = false,
  reason,
}: { dirty?: boolean; reason?: WorkspaceState["reason"] } = {}) => {
  const write = vi.fn<(data: string) => void>();
  const terminal = fakeShellTerminal({ write });
  const reset = vi.fn(() => new Promise<void>(() => undefined));
  const pendingReset = createNodePendingReset({
    initialFiles: nodeDefaultProject.files,
    isDirty: () => dirty,
    reset,
    discard: async () => undefined,
    currentFiles: async () => undefined,
    applySql: () => undefined,
  });
  await act(async () => {
    render(
      <ToastProvider>
        <RuntimeContext
          value={{
            project: nodeDefaultProject,
            embedded: true,
            runtime: Promise.resolve({ kind: "idle" }),
            workspace: createStore<WorkspaceState>({
              log: createStore([]),
              terminal,
              ...(reason && { reason }),
            }),
            sqlQuery: createStore(""),
            setSqlQuery: () => undefined,
            sqlEditorStates: new Map(),
            sqlResets: createStore(0),
            startup: createStore<Startup>({ kind: "started" }),
            installWarning: { shown: createStore(false), read: () => undefined },
            pendingReset,
          }}
        >
          <TerminalPane />
        </RuntimeContext>
      </ToastProvider>,
    );
  });
  act(() => pendingReset.start());
  return { write, reset, pendingReset };
};

const type = (data: string) => act(async () => terminals.at(-1)?.(data));

describe("読み上げの領域の名前", () => {
  it("読み込みを待つ間も「ターミナル」にする", () => {
    render(terminalFallback);

    expect(screen.queryByRole("region", { name: "ターミナル" })).not.toBeNull();
  });

  it("「ターミナル」にする", async () => {
    await show();

    expect(screen.queryByRole("region", { name: "ターミナル" })).not.toBeNull();
  });
});

describe("実行環境の起動の失敗", () => {
  it("領域の名前を保ったまま、「ターミナルを開けません」の見出しと理由を出す", async () => {
    await show({ reason: "failed" });

    expect([
      screen.queryByRole("region", { name: "ターミナル" }) !== null,
      screen.queryByText("ターミナルを開けません") !== null,
      screen.queryByText(/実行環境を起動できませんでした。/) !== null,
    ]).toStrictEqual([true, true, true]);
  });
});

describe("確定待ちの間の端末の入力", () => {
  it.each([
    ["DB を書き換えていないとき", false, 1],
    ["DB を書き換えて確認に替わるとき", true, 0],
  ])("%s、キー、補助のキーの行、貼り付けのどれもシェルに送らない", async (_, dirty, resets) => {
    for (const send of [
      () => type("\r"),
      () => act(async () => void fireEvent.click(screen.getByRole("button", { name: "Enter" }))),
      () =>
        act(
          async () =>
            void fireEvent.click(screen.getByTestId("playground-code-terminal-key-paste")),
        ),
    ]) {
      const page = await show({ dirty });
      await send();
      expect([page.write.mock.calls, page.reset.mock.calls.length]).toStrictEqual([[], resets]);
      cleanup();
    }
  });

  it.each([
    ["カーソルの位置の応答", "\u001B[1;1R"],
    ["フォーカスが入った報告", "\u001B[I"],
    ["フォーカスが外れた報告", "\u001B[O"],
  ])("%sは確定せず、シェルに送る", async (_, data) => {
    const page = await show();

    await type(data);

    expect([page.write.mock.calls, page.pendingReset.state.getSnapshot()]).toStrictEqual([
      [[data]],
      "pending",
    ]);
  });
});
