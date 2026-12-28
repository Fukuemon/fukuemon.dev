// @vitest-environment jsdom
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { shortcutKeymap } from "../code-editor/shortcut-keymap";
import { useShortcuts } from "./useShortcuts";

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});

/** キーを押して、ブラウザの操作を止めたかを返す。 */
const press = (target: Element, key: string, init: KeyboardEventInit = {}) =>
  !fireEvent.keyDown(target, { key, ...init });

const element = (html: string) => {
  document.body.insertAdjacentHTML("beforeend", html);
  const found = document.body.querySelector("[data-target]");
  if (!found) throw new Error("要素がない");
  return found;
};

describe("useShortcuts", () => {
  it("保存のキーで操作を呼び、ブラウザの操作を止める", () => {
    const save = vi.fn();
    renderHook(() => useShortcuts({ save }));
    expect(press(document.body, "s", { metaKey: true })).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("変換中は操作を呼ばず、ブラウザの操作だけを止める", () => {
    const save = vi.fn();
    renderHook(() => useShortcuts({ save }));
    expect(press(document.body, "s", { metaKey: true, isComposing: true })).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });

  it("操作を渡していないキーは、ブラウザの動きのままにする", () => {
    renderHook(() => useShortcuts({ save: vi.fn() }));
    expect(press(document.body, "Enter", { ctrlKey: true })).toBe(false);
  });

  it("端末の Ctrl+S は、端末に渡す", () => {
    const save = vi.fn();
    renderHook(() => useShortcuts({ save }));
    const target = element('<div class="xterm"><textarea data-target></textarea></div>');
    expect(press(target, "s", { ctrlKey: true })).toBe(false);
    expect(save).not.toHaveBeenCalled();
  });

  it("ほかの要素が先に受けた保存のキーは扱わず、? は扱う", () => {
    const save = vi.fn();
    const help = vi.fn();
    renderHook(() => useShortcuts({ save, help }));
    const target = element("<div data-target></div>");
    target.addEventListener("keydown", (event) => event.preventDefault());
    press(target, "s", { ctrlKey: true });
    press(target, "?");
    expect(save).not.toHaveBeenCalled();
    expect(help).toHaveBeenCalledTimes(1);
  });
});

describe("shortcutKeymap", () => {
  const editor = (actions: { save: () => void; run: () => void }) => {
    const view = new EditorView({
      parent: document.body,
      state: EditorState.create({ doc: "a", extensions: shortcutKeymap({ current: actions }) }),
    });
    return view;
  };

  it("保存と実行のキーで操作を呼び、文書を変えない", () => {
    const actions = { save: vi.fn(), run: vi.fn() };
    const view = editor(actions);
    expect(press(view.contentDOM, "s", { ctrlKey: true })).toBe(true);
    expect(press(view.contentDOM, "Enter", { ctrlKey: true })).toBe(true);
    expect(actions.save).toHaveBeenCalledTimes(1);
    expect(actions.run).toHaveBeenCalledTimes(1);
    expect(view.state.doc.toString()).toBe("a");
    view.destroy();
  });

  it("押し続けのキーは操作を呼ばず、ほかのキーは受けない", () => {
    const actions = { save: vi.fn(), run: vi.fn() };
    const view = editor(actions);
    expect(press(view.contentDOM, "s", { ctrlKey: true, repeat: true })).toBe(true);
    expect(press(view.contentDOM, "?")).toBe(false);
    expect(actions.save).not.toHaveBeenCalled();
    view.destroy();
  });
});
