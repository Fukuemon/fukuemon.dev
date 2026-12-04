import { describe, expect, it } from "vitest";

import { bufferText, isTabFocusToggle, keySequence, withCtrl } from "./terminal-keys";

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

describe("keySequence", () => {
  it.each([
    ["Escape", false, "\u001B"],
    ["Tab", false, "\t"],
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
      expect(keySequence(key, applicationCursor)).toBe(expected);
    },
  );
});

describe("withCtrl", () => {
  it.each([
    ["c", "\u0003"],
    ["C", "\u0003"],
    ["a", "\u0001"],
    ["z", "\u001A"],
    ["@", "\u0000"],
    ["[", "\u001B"],
    ["\\", "\u001C"],
    ["_", "\u001F"],
  ])("英字と記号の %j は制御の文字にする", (data, expected) => {
    expect(withCtrl(data)).toBe(expected);
  });

  it.each(["1", "あ", "ß", " "])("ほかの 1 文字 %j は、そのまま返す", (data) => {
    expect(withCtrl(data)).toBe(data);
  });

  it.each(["ls", "\u001B[1;1R", "\u001B"])("端末の応答と複数の文字 %j は組まない", (data) => {
    expect(withCtrl(data)).toBeUndefined();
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
