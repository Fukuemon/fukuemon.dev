// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LogTerminal } from "./log-terminal";
import { LogTerminalView } from "./LogTerminalView";

vi.mock("@xterm/xterm/css/xterm.css", () => ({}));
vi.mock("@xterm/addon-fit", () => ({ FitAddon: class {} }));
vi.mock("@xterm/xterm", () => ({
  /** xterm.js の端末の代わり。terminal.paste は、xterm.js と同じく onData に流す。 */
  Terminal: class {
    options = {};
    cols = 80;
    rows = 24;
    modes = { applicationCursorKeysMode: false, bracketedPasteMode: false };
    buffer = { active: { length: 0, getLine: () => undefined } };
    private listener?: (data: string) => void;
    loadAddon() {}
    open() {}
    focus() {}
    scrollToBottom() {}
    dispose() {}
    attachCustomKeyEventHandler() {}
    write(_data: string, callback?: () => void) {
      callback?.();
    }
    onData(listener: (data: string) => void) {
      this.listener = listener;
      terminals.push(this);
      return { dispose: () => {} };
    }
    input(data: string) {
      this.listener?.(data);
    }
    paste(data: string) {
      this.listener?.(data);
    }
  },
}));

type FakeTerminal = { input: (data: string) => void };
const terminals: FakeTerminal[] = [];

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const fakeLog = () =>
  ({
    output: { read: () => "", subscribe: () => () => {} },
    write: vi.fn<(data: string) => void>(),
    resize: vi.fn(),
  }) as unknown as LogTerminal & { write: ReturnType<typeof vi.fn<(data: string) => void>> };

let container: HTMLDivElement;
let root: Root;
let clipboard: { resolve: (text: string) => void; reject: () => void };

const show = (log: LogTerminal) => {
  act(() => root.render(<LogTerminalView log={log} theme={{ colors: {} } as never} />));
};
const byTestId = (id: string) => container.querySelector(`[data-testid="${id}"]`);
const click = (id: string) => {
  void act(() =>
    (byTestId(id) as HTMLButtonElement).dispatchEvent(new MouseEvent("click", { bubbles: true })),
  );
};
const input = (data: string) => {
  act(() => terminals.at(-1)?.input(data));
};

beforeEach(() => {
  terminals.length = 0;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("navigator", {
    clipboard: {
      readText: () =>
        new Promise<string>((resolve, reject) => {
          clipboard = { resolve, reject: () => reject(new Error("denied")) };
        }),
    },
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

describe("LogTerminalView の貼り付け", () => {
  it("読むのを待つ間に Ctrl を押しても、貼り付ける文字は Ctrl と組まず、Ctrl は次の入力のために残す", async () => {
    const log = fakeLog();
    show(log);
    click("playground-code-terminal-key-paste");
    click("playground-code-terminal-key-ctrl");
    await act(async () => clipboard.resolve("c"));
    expect(log.write.mock.calls).toEqual([["c"]]);
    expect(byTestId("playground-code-terminal-key-ctrl")?.getAttribute("aria-pressed")).toBe(
      "true",
    );
    input("c");
    expect(log.write.mock.calls.at(-1)).toEqual(["\u0003"]);
  });

  it("読むのを待つ間に実行環境を起動し直したら、読んだ文字を前にも後のシェルにも送らない", async () => {
    const before = fakeLog();
    const after = fakeLog();
    show(before);
    click("playground-code-terminal-key-paste");
    show(after);
    await act(async () => clipboard.resolve("rm -rf dist\n"));
    expect(before.write).not.toHaveBeenCalled();
    expect(after.write).not.toHaveBeenCalled();
  });

  it("読むのを待つ間に実行環境を起動し直したら、読めなかったことを知らせない", async () => {
    show(fakeLog());
    click("playground-code-terminal-key-paste");
    show(fakeLog());
    await act(async () => clipboard.reject());
    expect(byTestId("playground-code-terminal-paste-error")).toBeNull();
  });
});

describe("LogTerminalView の実行環境の起動し直し", () => {
  it("文字の面を閉じ、修飾のキーを外す", () => {
    show(fakeLog());
    click("playground-code-terminal-key-ctrl");
    click("playground-code-terminal-key-alt");
    click("playground-code-terminal-key-select");
    expect(byTestId("playground-code-terminal-text")).not.toBeNull();
    show(fakeLog());
    expect(byTestId("playground-code-terminal-text")).toBeNull();
    expect(byTestId("playground-code-terminal-key-ctrl")?.getAttribute("aria-pressed")).toBe(
      "false",
    );
    expect(byTestId("playground-code-terminal-key-alt")?.getAttribute("aria-pressed")).toBe(
      "false",
    );
  });

  it("貼り付けの失敗の知らせを消す", async () => {
    show(fakeLog());
    click("playground-code-terminal-key-paste");
    await act(async () => clipboard.resolve(""));
    expect(byTestId("playground-code-terminal-paste-error")).not.toBeNull();
    show(fakeLog());
    expect(byTestId("playground-code-terminal-paste-error")).toBeNull();
  });

  it("前の端末で立てた修飾のキーを、後の端末の入力と組まない", () => {
    const after = fakeLog();
    show(fakeLog());
    click("playground-code-terminal-key-ctrl");
    show(after);
    input("c");
    expect(after.write.mock.calls).toEqual([["c"]]);
  });
});
