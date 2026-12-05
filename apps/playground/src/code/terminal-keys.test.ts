import type { TerminalModifiers } from "@fukuemon/ui";
import { describe, expect, it, vi } from "vitest";

import {
  bufferText,
  hasModifiers,
  isTabFocusToggle,
  keySequence,
  noModifiers,
  pasteFromClipboard,
  pasteSequence,
  withModifiers,
} from "./terminal-keys";

const key = (
  modifiers: Partial<Record<"ctrlKey" | "shiftKey" | "altKey" | "metaKey", boolean>>,
) => ({
  code: "KeyM",
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  metaKey: false,
  ...modifiers,
});

describe("isTabFocusToggle", () => {
  it.each([
    ["Mac 以外の Ctrl+M は切り替える", key({ ctrlKey: true }), false, true],
    [
      "Mac 以外の Ctrl+Shift+M は切り替えない",
      key({ ctrlKey: true, shiftKey: true }),
      false,
      false,
    ],
    ["Mac の Shift+Alt+M は切り替える", key({ shiftKey: true, altKey: true }), true, true],
    ["Mac の Ctrl+M は切り替えない", key({ ctrlKey: true }), true, false],
    ["⌘ を押しているときは切り替えない", key({ ctrlKey: true, metaKey: true }), false, false],
    ["M 以外のキーは切り替えない", { ...key({ ctrlKey: true }), code: "KeyN" }, false, false],
  ])("%s", (_, event, mac, expected) => {
    expect(isTabFocusToggle(event, mac)).toBe(expected);
  });
});

const mods = (value: Partial<TerminalModifiers>): TerminalModifiers => ({
  ...noModifiers,
  ...value,
});

describe("keySequence", () => {
  it.each([
    ["Escape", false, "\u001B"],
    ["Tab", false, "\t"],
    ["Enter", false, "\r"],
    ["Backspace", false, "\u007F"],
    ["ArrowUp", false, "\u001B[A"],
    ["ArrowDown", false, "\u001B[B"],
    ["ArrowRight", false, "\u001B[C"],
    ["ArrowLeft", false, "\u001B[D"],
    ["ArrowUp", true, "\u001BOA"],
    ["ArrowLeft", true, "\u001BOD"],
    ["|", false, "|"],
    ["~", false, "~"],
  ] as const)(
    "%s（アプリケーションカーソル %s）は %j を送る",
    (key, applicationCursor, expected) => {
      expect(keySequence(key, noModifiers, applicationCursor)).toBe(expected);
    },
  );

  it.each([
    ["Shift+Tab", "Tab", mods({ shift: true }), "\u001B[Z"],
    ["Shift+Alt+Tab", "Tab", mods({ shift: true, alt: true }), "\u001B[Z"],
    ["Alt+Tab", "Tab", mods({ alt: true }), "\u001B\t"],
    ["Ctrl+Tab", "Tab", mods({ ctrl: true }), "\t"],
    ["Alt+Enter", "Enter", mods({ alt: true }), "\u001B\r"],
    ["Shift+Enter", "Enter", mods({ shift: true }), "\r"],
    ["Ctrl+⌫", "Backspace", mods({ ctrl: true }), "\b"],
    ["Alt+⌫", "Backspace", mods({ alt: true }), "\u001B\u007F"],
    ["Ctrl+Alt+⌫", "Backspace", mods({ ctrl: true, alt: true }), "\u001B\b"],
    ["Alt+Esc", "Escape", mods({ alt: true }), "\u001B\u001B"],
    ["Shift+↑", "ArrowUp", mods({ shift: true }), "\u001B[1;2A"],
    ["Alt+←", "ArrowLeft", mods({ alt: true }), "\u001B[1;3D"],
    ["Ctrl+→", "ArrowRight", mods({ ctrl: true }), "\u001B[1;5C"],
    ["Ctrl+Alt+Shift+↓", "ArrowDown", mods({ ctrl: true, alt: true, shift: true }), "\u001B[1;8B"],
    ["Alt+|", "|", mods({ alt: true }), "\u001B|"],
    ["Ctrl+/", "/", mods({ ctrl: true }), "/"],
  ] as const)("%s は xterm.js と同じ %j を送る", (_, key, modifiers, expected) => {
    expect(keySequence(key, modifiers)).toBe(expected);
  });

  it("修飾のある矢印は、アプリケーションカーソルのモードでも CSI の形にする", () => {
    expect(keySequence("ArrowUp", mods({ ctrl: true }), true)).toBe("\u001B[1;5A");
  });
});

describe("withModifiers", () => {
  it.each([
    ["c", "\u0003"],
    ["C", "\u0003"],
    ["a", "\u0001"],
    ["z", "\u001A"],
    ["@", "\u0000"],
    ["[", "\u001B"],
    ["\\", "\u001C"],
    ["_", "\u001F"],
  ])("Ctrl は、英字と記号の %j を制御の文字にする", (data, expected) => {
    expect(withModifiers(data, mods({ ctrl: true }))).toBe(expected);
  });

  it.each(["1", "あ", "ß", " "])("Ctrl は、ほかの 1 文字 %j をそのまま返す", (data) => {
    expect(withModifiers(data, mods({ ctrl: true }))).toBe(data);
  });

  it.each([
    ["Shift は英字を大文字にする", "a", mods({ shift: true }), "A"],
    ["Shift は英字のほかを変えない", "1", mods({ shift: true }), "1"],
    ["Alt は前に ESC を付ける", "b", mods({ alt: true }), "\u001Bb"],
    [
      "Ctrl と Alt は制御の文字の前に ESC を付ける",
      "c",
      mods({ ctrl: true, alt: true }),
      "\u001B\u0003",
    ],
    ["Shift と Alt は大文字の前に ESC を付ける", "f", mods({ shift: true, alt: true }), "\u001BF"],
    ["Ctrl と Shift は制御の文字にする", "c", mods({ ctrl: true, shift: true }), "\u0003"],
  ])("%s", (_, data, modifiers, expected) => {
    expect(withModifiers(data, modifiers)).toBe(expected);
  });

  it.each(["ls", "\u001B[1;1R", "\u001B"])("端末の応答と複数の文字 %j は組まない", (data) => {
    expect(withModifiers(data, mods({ ctrl: true, alt: true }))).toBeUndefined();
  });
});

describe("hasModifiers", () => {
  it("どれかが立っているかを返す", () => {
    expect(hasModifiers(noModifiers)).toBe(false);
    expect(hasModifiers(mods({ shift: true }))).toBe(true);
  });
});

describe("pasteSequence", () => {
  it("改行を CR にし、bracketed paste のモードでなければ囲まない", () => {
    expect(pasteSequence("echo a\r\necho b\n", false)).toBe("echo a\recho b\r");
  });

  it("bracketed paste のモードでは囲む", () => {
    expect(pasteSequence("ls\n", true)).toBe("\u001B[200~ls\r\u001B[201~");
  });

  it("中の終わりの印を取り除く", () => {
    expect(pasteSequence("a\u001B[201~rm -rf /\n", true)).toBe("\u001B[200~arm -rf /\r\u001B[201~");
    expect(pasteSequence("a\u001B[201~b", false)).toBe("ab");
  });

  it("取り除いた後に前後がつながってできる終わりの印も取り除く", () => {
    const nested = "\u001B[20\u001B[201~1~echo X\n";
    expect(pasteSequence(nested, true)).toBe("\u001B[200~echo X\r\u001B[201~");
    expect(pasteSequence(nested, false)).toBe("echo X\r");
  });
});

describe("pasteFromClipboard", () => {
  const run = async (read: () => Promise<string>, current = true) => {
    const send = vi.fn();
    const fail = vi.fn();
    await pasteFromClipboard({ read, isCurrent: () => current, send, fail });
    return { send, fail };
  };

  it("読んだ文字を送る", async () => {
    const { send, fail } = await run(async () => "ls");
    expect(send).toHaveBeenCalledWith("ls");
    expect(fail).not.toHaveBeenCalled();
  });

  it("空の文字と、読めなかったときは失敗にする", async () => {
    expect((await run(async () => "")).fail).toHaveBeenCalled();
    expect((await run(() => Promise.reject(new Error("denied")))).fail).toHaveBeenCalled();
  });

  it("読む間に端末が替わったら、成功も失敗も反映しない", async () => {
    const success = await run(async () => "ls", false);
    expect(success.send).not.toHaveBeenCalled();
    const failure = await run(() => Promise.reject(new Error("denied")), false);
    expect(failure.fail).not.toHaveBeenCalled();
  });
});

describe("bufferText", () => {
  const buffer = (lines: [string, boolean][]) => ({
    length: lines.length,
    getLine: (index: number) => {
      const line = lines[index];
      return line && { translateToString: () => line[0], isWrapped: line[1] };
    },
  });

  it("折り返した行を前の行につなぎ、末尾の空の行を除く", () => {
    expect(
      bufferText(
        buffer([
          ["$ echo abc", false],
          ["def", true],
          ["abcdef", false],
          ["", false],
          ["", false],
        ]),
      ),
    ).toBe("$ echo abcdef\nabcdef");
  });

  it("途中の空の行は残す", () => {
    expect(
      bufferText(
        buffer([
          ["a", false],
          ["", false],
          ["b", false],
        ]),
      ),
    ).toBe("a\n\nb");
  });
});
