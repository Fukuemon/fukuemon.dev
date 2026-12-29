// @vitest-environment jsdom
import { completionStatus, startCompletion } from "@codemirror/autocomplete";
import { javascript } from "@codemirror/lang-javascript";
import { sql } from "@codemirror/lang-sql";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";

import { codeEditorExtensions } from "./extensions";

const views: EditorView[] = [];

afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
});

describe.each([
  { name: "コード", language: () => javascript(), word: "con" },
  { name: "SQL", language: () => sql(), word: "sel" },
])("$name の入力欄の Esc と Tab", ({ name, language, word }) => {
  const open = () => {
    const view = new EditorView({
      parent: document.body,
      extensions: [codeEditorExtensions({ label: name }), language()],
    });
    views.push(view);
    view.focus();
    const type = (text: string) =>
      view.dispatch({
        changes: { from: view.state.doc.length, insert: text },
        selection: { anchor: view.state.doc.length + text.length },
        userEvent: "input.type",
      });
    const press = (key: string, keyCode: number) => {
      const event = new KeyboardEvent("keydown", { key, keyCode, bubbles: true, cancelable: true });
      view.contentDOM.dispatchEvent(event);
      return event;
    };
    const escape = () => press("Escape", 27);
    // constraint: エディタが Tab を受け取らないときは、ブラウザがフォーカスを次へ移す
    const tabLeaves = () => {
      const before = view.state.doc.toString();
      const event = press("Tab", 9);
      return !event.defaultPrevented && view.state.doc.toString() === before;
    };
    const list = () => view.dom.querySelector(".cm-tooltip-autocomplete");
    return { view, type, escape, tabLeaves, list };
  };

  it("候補を準備している間の Esc 1 回と Tab で、外へ移る", () => {
    const { view, type, escape, tabLeaves, list } = open();
    type(word);
    expect([completionStatus(view.state), list()]).toStrictEqual(["pending", null]);
    escape();
    expect(completionStatus(view.state)).toBeNull();
    expect(tabLeaves()).toBe(true);
  });

  it("候補が見えているときの Esc は閉じるだけで、もう一度の Esc と Tab で外へ移る", async () => {
    const { view, type, escape, tabLeaves, list } = open();
    type(word);
    await vi.waitFor(() => expect(list()).not.toBeNull());
    escape();
    expect([completionStatus(view.state), list()]).toStrictEqual([null, null]);
    expect(tabLeaves()).toBe(false);
    escape();
    expect(tabLeaves()).toBe(true);
  });

  it("一覧を出したまま次の候補を準備している間の Esc も、閉じるだけにする", async () => {
    const { view, type, escape, tabLeaves, list } = open();
    type(word);
    await vi.waitFor(() => expect(list()).not.toBeNull());
    startCompletion(view);
    expect([completionStatus(view.state), list() !== null]).toStrictEqual(["pending", true]);
    escape();
    expect(tabLeaves()).toBe(false);
  });

  it("補完の準備が終わった後の Esc と Tab で、外へ移る", async () => {
    const { view, type, escape, tabLeaves, list } = open();
    type("zzqq");
    await vi.waitFor(() => expect(completionStatus(view.state)).toBeNull());
    expect(list()).toBeNull();
    escape();
    expect(tabLeaves()).toBe(true);
  });
});
