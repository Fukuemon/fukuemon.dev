// @vitest-environment jsdom
import { toVsCodeTheme } from "@fukuemon/ui";
import { createOutputLog } from "@fukuemon/node-runtime";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createInstallWarning } from "../session/launch/install-warning.adapter";
import type { ShellTerminal } from "../session/launch/log-terminal.adapter";
import { TerminalView } from "./TerminalView.container";
import { fakeShellTerminal } from "../session/fake-session.adapter";
import { fakeStorage } from "../../../shared/lib/fake-storage.logic";
import { htmlElement } from "../../../shared/lib/present.logic";

vi.mock("@xterm/xterm/css/xterm.css", () => ({}));
vi.mock("@xterm/addon-fit", () => ({
  /** 何もしないアドオンの代わり。`new` で作られるので、function にする。 */
  FitAddon: function () {
    return {};
  },
}));
vi.mock("@xterm/xterm", () => ({
  /** xterm.js の端末の代わり。terminal.paste は、xterm.js と同じく onData に流す。`new` で作られるので、function にする。 */
  Terminal: function () {
    let listener: ((data: string) => void) | undefined;
    const terminal = {
      options: {},
      cols: 80,
      rows: 24,
      modes: { applicationCursorKeysMode: false, bracketedPasteMode: false },
      buffer: { active: { length: 0, getLine: () => undefined } },
      loadAddon() {},
      open() {},
      focus() {},
      scrollToBottom() {},
      dispose() {},
      attachCustomKeyEventHandler(handler: (event: KeyboardEvent) => boolean) {
        keyHandlers.push(handler);
      },
      write(data: string, callback?: () => void) {
        // constraint: xterm.js は書き込みを後で処理し、その中の問い合わせへの応答を onData に流す
        const process = () => {
          written.push(data);
          if (data.includes(COLOR_QUERY)) listener?.(COLOR_REPLY);
          callback?.();
        };
        if (deferred.enabled) deferred.queue.push(process);
        else process();
      },
      onData(next: (data: string) => void) {
        listener = next;
        terminals.push(terminal);
        return { dispose: () => {} };
      },
      input(data: string) {
        listener?.(data);
      },
      paste(data: string) {
        listener?.(data);
      },
    };
    return terminal;
  },
}));

type FakeTerminal = { input: (data: string) => void };
const terminals: FakeTerminal[] = [];
const written: string[] = [];
const keyHandlers: ((event: KeyboardEvent) => boolean)[] = [];
/** enabled の間は、書き込みを queue にためる。処理は、テストが queue から取り出して進める。 */
const deferred: { enabled: boolean; queue: (() => void)[] } = { enabled: false, queue: [] };
const COLOR_QUERY = "\u001B]11;?\u001B\\";
const COLOR_REPLY = "\u001B]11;rgb:1e1e/1e1e/1e1e\u001B\\";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const fakeShell = () => {
  const write = vi.fn<(data: string) => void>();
  return { ...fakeShellTerminal({ write }), write };
};

let container: HTMLDivElement;
let root: Root;
let clipboard: { resolve: (text: string) => void; reject: () => void };

const show = (
  shell: ShellTerminal,
  onInput?: (data: string) => boolean | void,
  idleHint?: string,
) => {
  act(() =>
    root.render(
      <TerminalView
        idleHint={idleHint}
        shell={shell}
        onInput={onInput}
        theme={{ name: "dark", type: "dark", colors: {}, tokenColors: [] }}
      />,
    ),
  );
};
const byTestId = (id: string) => container.querySelector(`[data-testid="${id}"]`);
const click = (id: string) => {
  void act(() =>
    htmlElement(byTestId(id)).dispatchEvent(new MouseEvent("click", { bubbles: true })),
  );
};
const input = (data: string) => {
  act(() => terminals.at(-1)?.input(data));
};

beforeEach(() => {
  terminals.length = 0;
  written.length = 0;
  deferred.enabled = false;
  deferred.queue.length = 0;
  vi.stubGlobal("ResizeObserver", function () {
    return { observe() {}, disconnect() {} };
  });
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

describe("TerminalView の貼り付け", () => {
  it("読むのを待つ間に Ctrl を押しても、貼り付ける文字は Ctrl と組まず、Ctrl は次の入力のために残す", async () => {
    const shell = fakeShell();
    show(shell);
    click("playground-code-terminal-key-paste");
    click("playground-code-terminal-key-ctrl");
    await act(async () => clipboard.resolve("c"));
    expect(shell.write.mock.calls).toEqual([["c"]]);
    expect(byTestId("playground-code-terminal-key-ctrl")?.getAttribute("aria-pressed")).toBe(
      "true",
    );
    input("c");
    expect(shell.write.mock.calls.at(-1)).toEqual(["\u0003"]);
  });

  it("読むのを待つ間に実行環境を起動し直したら、読んだ文字を前にも後のシェルにも送らない", async () => {
    const before = fakeShell();
    const after = fakeShell();
    show(before);
    click("playground-code-terminal-key-paste");
    show(after);
    await act(async () => clipboard.resolve("rm -rf dist\n"));
    expect(before.write).not.toHaveBeenCalled();
    expect(after.write).not.toHaveBeenCalled();
  });

  it("読むのを待つ間に実行環境を起動し直したら、読めなかったことを知らせない", async () => {
    show(fakeShell());
    click("playground-code-terminal-key-paste");
    show(fakeShell());
    await act(async () => clipboard.reject());
    expect(byTestId("playground-code-terminal-paste-error")).toBeNull();
  });
});

describe("TerminalView の実行環境の起動し直し", () => {
  it("文字の面を閉じ、修飾のキーを外す", () => {
    show(fakeShell());
    click("playground-code-terminal-key-ctrl");
    click("playground-code-terminal-key-alt");
    click("playground-code-terminal-key-select");
    expect(byTestId("playground-code-terminal-text")).not.toBeNull();
    show(fakeShell());
    expect(byTestId("playground-code-terminal-text")).toBeNull();
    expect(byTestId("playground-code-terminal-key-ctrl")?.getAttribute("aria-pressed")).toBe(
      "false",
    );
    expect(byTestId("playground-code-terminal-key-alt")?.getAttribute("aria-pressed")).toBe(
      "false",
    );
  });

  it("貼り付けの失敗の知らせを消す", async () => {
    show(fakeShell());
    click("playground-code-terminal-key-paste");
    await act(async () => clipboard.resolve(""));
    expect(byTestId("playground-code-terminal-paste-error")).not.toBeNull();
    show(fakeShell());
    expect(byTestId("playground-code-terminal-paste-error")).toBeNull();
  });

  it("前の端末で立てた修飾のキーを、後の端末の入力と組まない", () => {
    const after = fakeShell();
    show(fakeShell());
    click("playground-code-terminal-key-ctrl");
    show(after);
    input("c");
    expect(after.write.mock.calls).toEqual([["c"]]);
  });
});

const clickKey = (label: string) => {
  const button = [...container.querySelectorAll("button")].find((b) => b.textContent === label);
  act(() => void button?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
};

describe("TerminalView の入力の読み取り", () => {
  it("キーボード、補助のキーの行、貼り付けの入力を、送る前に onInput に渡す", async () => {
    const shell = fakeShell();
    const onInput = vi.fn<(data: string) => void>();
    show(shell, onInput);
    input("npm i");
    clickKey("Enter");
    click("playground-code-terminal-key-paste");
    await act(async () => clipboard.resolve("npx create-vite\n"));
    expect(onInput.mock.calls).toEqual([["npm i"], ["\r"], ["npx create-vite\r"]]);
    expect(shell.write.mock.calls).toEqual(onInput.mock.calls);
  });

  it("onInput が false を返した入力は、キーボード、補助のキーの行、貼り付けのどれも送らない", async () => {
    const shell = fakeShell();
    show(shell, () => false);
    input("npm i");
    clickKey("Enter");
    click("playground-code-terminal-key-paste");
    await act(async () => clipboard.resolve("npx create-vite\n"));
    expect(shell.write).not.toHaveBeenCalled();
  });

  it("onInput が失敗しても、入力を送る", () => {
    const shell = fakeShell();
    show(shell, () => {
      throw new Error("読めない");
    });
    expect(() => input("ls")).toThrow();
    expect(shell.write.mock.calls).toEqual([["ls"]]);
  });

  it.each([["取得"], ["書き込み"]])(
    "sessionStorage の%sが失敗しても、入力したコマンドを送り、注意はそのページで 1 回だけ出す",
    (kind) => {
      const storage = fakeStorage({
        getItem: () => null,
        setItem: () => {
          throw new DOMException("full", "QuotaExceededError");
        },
      });
      const warning = createInstallWarning({
        device: { userAgent: "iPhone", maxTouchPoints: 5, vendor: "Apple Computer, Inc." },
        storage:
          kind === "取得"
            ? () => {
                throw new DOMException("denied", "SecurityError");
              }
            : () => storage,
      });
      const shell = fakeShell();
      show(shell, (data) => warning.read(shell, data));
      input("npm i\r");
      expect(warning.shown.getSnapshot()).toBe(true);
      warning.dismiss();
      input("pnpm add react\r");
      expect(warning.shown.getSnapshot()).toBe(false);
      expect(shell.write.mock.calls).toEqual([["npm i\r"], ["pnpm add react\r"]]);
    },
  );
});

describe("TerminalView の起動前の案内", () => {
  it("出力が空で idleHint があるときは、最初の行に控えめな文字の色で案内を出す", () => {
    const color = toVsCodeTheme("light").colors["terminal.foreground"] ?? "";
    const channels = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16)).join(";");
    const style = window.getComputedStyle.bind(window);
    const spy = vi.spyOn(window, "getComputedStyle").mockImplementation((element) => {
      const computed = style(element);
      vi.spyOn(computed, "getPropertyValue").mockImplementation((name) =>
        name === "--app-color-text-secondary" ? color : "",
      );
      return computed;
    });
    show(fakeShell(), undefined, "文字を入力すると、実行環境を起動します。");
    expect(written).toStrictEqual([
      `\u001B[38;2;${channels}m文字を入力すると、実行環境を起動します。\u001B[0m\r\n`,
    ]);
    spy.mockRestore();
  });

  it("案内を出している間にテーマが替わると、案内を書き直す", () => {
    const shell = fakeShell();
    show(shell, undefined, "案内");
    show(shell, undefined, "案内");
    expect(written.join("").split("\u001Bc").at(-1)).toBe("案内\u001B[0m\r\n");
    expect(written).toHaveLength(2);
  });

  it.each<[string, string, string | undefined, string]>([
    ["出力が既にある", "$ node\r\n", "文字を入力すると、実行環境を起動します。", "$ node\r\n"],
    ["idleHint が無い", "", undefined, ""],
  ])("%sときは、案内を出さない", (_, output, idleHint, expected) => {
    const shell = fakeShellTerminal({
      output: { read: () => output, subscribe: () => () => undefined },
    });
    show(shell, undefined, idleHint);
    expect(written).toStrictEqual([expected]);
  });

  it("案内を外す前に届いた背景色の問い合わせは、書き直しで応答を二重に送らず、書き直しの間の入力は 1 度だけ送る", () => {
    const output = createOutputLog();
    const write = vi.fn<(data: string) => void>();
    const shell = fakeShellTerminal({ output, write });
    show(shell, undefined, "文字を入力すると、実行環境を起動します。");
    act(() => output.append(COLOR_QUERY));
    deferred.enabled = true;
    show(shell);
    act(() => deferred.queue.shift()?.());
    input("ls");
    act(() => deferred.queue.shift()?.());
    expect(write.mock.calls).toStrictEqual([[COLOR_REPLY], ["ls"]]);
  });

  /** 端末の画面に残る文字。初期に戻す制御の文字より前は、画面から消える。 */
  const screen = () => written.join("").split("\u001Bc").at(-1);

  it.each([["案内を外した後に出力が届く"], ["案内を外す前に最初の出力が届く"]])(
    "%sと、案内は残らず、出力は全て残る",
    (order) => {
      const output = createOutputLog();
      const shell = fakeShellTerminal({ output });
      const hint = "文字を入力すると、実行環境を起動します。";
      show(shell, undefined, hint);
      if (order === "案内を外す前に最初の出力が届く") act(() => output.append("$ npm install\r\n"));
      show(shell);
      if (order === "案内を外した後に出力が届く") act(() => output.append("$ npm install\r\n"));
      act(() => output.append("added 1 package\r\n"));
      expect(screen()).toBe("$ npm install\r\nadded 1 package\r\n");
    },
  );
});

describe("ターミナルから外へ抜ける案内", () => {
  const hint = () =>
    container.querySelector('[data-testid="playground-code-terminal-leave-hint"]')?.textContent;
  const screen = () => htmlElement(container.querySelector('div[class*="terminal"]'));

  it("端末にフォーカスがある間だけ出す", () => {
    show(fakeShell());
    const outside = document.body.appendChild(document.createElement("button"));
    const input = screen().appendChild(document.createElement("textarea"));
    const before = hint();
    act(() => input.focus());
    const focused = hint();
    act(() => outside.focus());
    const after = hint();
    outside.remove();
    expect({ before, focused, after }).toStrictEqual({
      before: "",
      focused: "Ctrl+M のあと Tab で外へ移れます",
      after: "",
    });
  });

  it("案内のキーの後の Tab は、端末が受けずにフォーカスの移動にする", () => {
    keyHandlers.length = 0;
    show(fakeShell());
    const handler = keyHandlers.at(-1);
    const press = (init: KeyboardEventInit) => handler?.(new KeyboardEvent("keydown", init));
    const before = press({ key: "Tab", code: "Tab" });
    press({ key: "m", code: "KeyM", ctrlKey: true });
    const after = press({ key: "Tab", code: "Tab" });
    expect({ before, after }).toStrictEqual({ before: true, after: false });
  });
});
