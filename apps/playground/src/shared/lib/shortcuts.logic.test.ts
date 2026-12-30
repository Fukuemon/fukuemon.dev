import { describe, expect, it } from "vitest";

import { frameShortcut } from "./shortcuts.logic";

const key = (value: string, init: Partial<Parameters<typeof frameShortcut>[0]> = {}) => ({
  key: value,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  isComposing: false,
  repeat: false,
  keyCode: 0,
  ...init,
});

const page = { terminal: false, field: false, dialog: false };
const terminal = { ...page, terminal: true };
const field = { ...page, field: true };
const dialog = { ...page, dialog: true };

describe("frameShortcut", () => {
  it.each([
    ["Command+S", key("s", { metaKey: true }), page, "save"],
    ["Ctrl+S", key("s", { ctrlKey: true }), page, "save"],
    ["大文字の Ctrl+S", key("S", { ctrlKey: true }), page, "save"],
    ["入力の欄の Ctrl+S", key("s", { ctrlKey: true }), field, "save"],
    ["ダイアログの Ctrl+S", key("s", { ctrlKey: true }), dialog, "save"],
    ["Command+Enter", key("Enter", { metaKey: true }), page, "run"],
    ["?", key("?", { shiftKey: true }), page, "help"],
    ["端末の Command+S", key("s", { metaKey: true }), terminal, "save"],
    ["端末の Ctrl+S", key("s", { ctrlKey: true }), terminal, undefined],
    ["端末の Command+Enter", key("Enter", { metaKey: true }), terminal, undefined],
    ["端末の ?", key("?"), terminal, undefined],
    ["入力の欄の ?", key("?"), field, undefined],
    ["ダイアログの ?", key("?"), dialog, undefined],
    ["ダイアログの Ctrl+Enter", key("Enter", { ctrlKey: true }), dialog, undefined],
    ["Ctrl+Shift+S", key("s", { ctrlKey: true, shiftKey: true }), page, undefined],
    ["Ctrl+Alt+S", key("s", { ctrlKey: true, altKey: true }), page, undefined],
    ["S", key("s"), page, undefined],
    ["Ctrl+A", key("a", { ctrlKey: true }), page, undefined],
    ["変換中の Command+S", key("s", { metaKey: true, isComposing: true }), page, "blocked"],
    ["変換の確定の keyCode", key("s", { metaKey: true, keyCode: 229 }), page, "blocked"],
    ["押し続けの Command+S", key("s", { metaKey: true, repeat: true }), page, "blocked"],
  ])("%s は %4$s にする", (_, event, place, expected) => {
    expect(frameShortcut(event, place)).toBe(expected);
  });
});
