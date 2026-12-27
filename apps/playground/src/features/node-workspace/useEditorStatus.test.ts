// @vitest-environment jsdom
import { indentUnit } from "@codemirror/language";
import { EditorSelection, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createEditorStatusStore } from "./useEditorStatus";

const views: EditorView[] = [];

afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
  vi.useRealTimers();
});

const open = (doc: string, extensions: Extension[]) => {
  const view = new EditorView({ doc, parent: document.body, extensions });
  views.push(view);
  return view;
};

const frames = () => {
  const queue = new Map<number, FrameRequestCallback>();
  let next = 1;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    queue.set(next, callback);
    return next++;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
    queue.delete(id);
  });
  return () => {
    for (const [id, callback] of queue) {
      queue.delete(id);
      callback(0);
    }
  };
};

describe("createEditorStatusStore", () => {
  it("作ったときとカーソルが動いたときに、行と列とインデントを書く", () => {
    const store = createEditorStatusStore();
    const listener = vi.fn();
    store.subscribe(listener);
    const view = open("abc\ndef", [store.reporter("src/a.ts", "read-only")]);
    expect(store.getSnapshot()).toStrictEqual({
      path: "src/a.ts",
      line: 1,
      column: 1,
      indent: "スペース: 2",
    });
    view.dispatch({ selection: EditorSelection.cursor(6) });
    expect(store.getSnapshot()).toMatchObject({ line: 2, column: 3 });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("文字を打つと、列を書き直す", () => {
    const store = createEditorStatusStore();
    const view = open("", [store.reporter("a.ts", "read-only")]);
    view.dispatch({ changes: { from: 0, insert: "abc" }, selection: EditorSelection.cursor(3) });
    expect(store.getSnapshot()).toMatchObject({ line: 1, column: 4 });
  });

  it("最初に作ったエディタでも、ほかの要素にあるフォーカスは奪わない", () => {
    const flush = frames();
    const store = createEditorStatusStore();
    const button = document.createElement("button");
    document.body.append(button);
    button.focus();
    const first = open("", [store.reporter("a.ts", "read-only")]);
    flush();
    expect(first.hasFocus).toBe(false);
    expect(document.activeElement).toBe(button);
    button.remove();
  });

  it("フォーカスを置く前のフレームまでに訪問者が移したフォーカスは、奪わない", () => {
    const flush = frames();
    const store = createEditorStatusStore();
    const first = open("", [store.reporter("a.ts", "read-only")]);
    const button = document.createElement("button");
    document.body.append(button);
    button.focus();
    flush();
    expect(first.hasFocus).toBe(false);
    button.remove();
  });

  it("タブのインデントは「タブ」と書く", () => {
    const store = createEditorStatusStore();
    open("", [indentUnit.of("\t"), store.reporter("main.go", "read-only")]);
    expect(store.getSnapshot()?.indent).toBe("タブ");
  });

  it("閉じたエディタの状態は消し、ほかのファイルの状態は消さない", () => {
    const store = createEditorStatusStore();
    open("", [store.reporter("a.ts", "read-only")]).destroy();
    expect(store.getSnapshot()).toBeUndefined();
    const old = open("", [store.reporter("a.ts", "read-only")]);
    open("", [store.reporter("b.ts", "read-only")]);
    old.destroy();
    expect(store.getSnapshot()?.path).toBe("b.ts");
  });

  it("最初に作ったエディタにだけフォーカスを置き、同じ実行環境で作り直したエディタには置かない", () => {
    const flush = frames();
    const store = createEditorStatusStore();
    const first = open("", [store.reporter("a.ts", "read-only")]);
    flush();
    expect(first.hasFocus).toBe(true);
    const button = document.createElement("button");
    document.body.append(button);
    button.focus();
    const second = open("", [store.reporter("b.ts", "read-only")]);
    flush();
    expect(second.hasFocus).toBe(false);
    button.remove();
  });

  it("実行環境が替わって作り直したときは、フォーカスがどこにも無いときだけ置き直す", () => {
    const flush = frames();
    const store = createEditorStatusStore();
    const readOnly = open("", [store.reporter("a.ts", "read-only")]);
    flush();
    readOnly.destroy();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const booted = open("", [store.reporter("a.ts", "1")]);
    flush();
    expect(booted.hasFocus).toBe(true);

    const button = document.createElement("button");
    document.body.append(button);
    button.focus();
    booted.destroy();
    const restarted = open("", [store.reporter("a.ts", "2")]);
    flush();
    expect(restarted.hasFocus).toBe(false);
    button.remove();
  });

  it("フォーカスを置く前に閉じたときは、次に作るエディタが置く", () => {
    const flush = frames();
    const store = createEditorStatusStore();
    open("", [store.reporter("a.ts", "read-only")]).destroy();
    const again = open("", [store.reporter("a.ts", "read-only")]);
    flush();
    expect(again.hasFocus).toBe(true);
  });

  it("autoFocus が false のときは、最初に作ったエディタにも実行環境が替わったエディタにもフォーカスを置かない", () => {
    const flush = frames();
    const store = createEditorStatusStore({ autoFocus: false });
    const first = open("", [store.reporter("a.ts", "reset:0")]);
    flush();
    const firstFocused = first.hasFocus;
    first.destroy();
    const next = open("", [store.reporter("a.ts", "reset:1")]);
    flush();
    expect({ first: firstFocused, next: next.hasFocus }).toStrictEqual({
      first: false,
      next: false,
    });
  });
});
