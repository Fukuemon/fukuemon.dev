// @vitest-environment jsdom
import { completionStatus } from "@codemirror/autocomplete";
import { javascript } from "@codemirror/lang-javascript";
import { sql } from "@codemirror/lang-sql";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";

import { codeEditorExtensions } from "./extensions";
import { overlapsArea } from "./visible-area.logic";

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

  it("補完の準備が終わった後の Esc と Tab で、外へ移る", async () => {
    const { view, type, escape, tabLeaves, list } = open();
    type("zzqq");
    await vi.waitFor(() => expect(completionStatus(view.state)).toBeNull());
    expect(list()).toBeNull();
    escape();
    expect(tabLeaves()).toBe(true);
  });
});

describe("overlapsArea", () => {
  const viewport = { left: 0, top: 0, width: 800, height: 600 };
  const list = { left: 40, top: 40, width: 200, height: 100 };

  it.each([
    { name: "配置の前", rect: { ...list, left: 0, top: -10000 }, expected: false },
    { name: "表示中", rect: list, expected: true },
    { name: "一部だけ画面の中", rect: { ...list, top: 550 }, expected: true },
    { name: "画面の下の外", rect: { ...list, top: 700 }, expected: false },
    { name: "画面の右の外", rect: { ...list, left: 900 }, expected: false },
    { name: "上の辺に接するだけ", rect: { ...list, top: -100 }, expected: false },
    { name: "右の辺に接するだけ", rect: { ...list, left: 800 }, expected: false },
    { name: "大きさが 0", rect: { ...list, width: 0, height: 0 }, expected: false },
  ])("$name", ({ rect, expected }) => {
    expect(overlapsArea(rect, viewport)).toBe(expected);
  });

  it("表示領域がずれているときは、ずれた範囲で判定する", () => {
    expect(overlapsArea(list, { ...viewport, top: 300 })).toBe(false);
  });
});
