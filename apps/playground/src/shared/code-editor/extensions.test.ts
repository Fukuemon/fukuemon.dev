// @vitest-environment jsdom
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";

import { codeEditorExtensions } from "./extensions";

const views: EditorView[] = [];

afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
});

const open = (onRun: () => void) => {
  const view = new EditorView({
    doc: "select 1;",
    parent: document.body,
    extensions: codeEditorExtensions({ label: "SQL", onRun }),
  });
  views.push(view);
  const press = (init: KeyboardEventInit) =>
    view.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter", ...init }),
    );
  return { view, press };
};

describe("codeEditorExtensions の実行のキー", () => {
  it("Ctrl と Enter の押し続けは、最初の 1 回だけ実行し、改行を足さない", () => {
    const onRun = vi.fn();
    const { view, press } = open(onRun);
    press({ ctrlKey: true });
    press({ ctrlKey: true, repeat: true });
    press({ ctrlKey: true, repeat: true });
    expect([onRun.mock.calls.length, view.state.doc.toString()]).toStrictEqual([1, "select 1;"]);
  });

  it("変換中は実行せず、改行も足さない", () => {
    const onRun = vi.fn();
    const { view, press } = open(onRun);
    press({ ctrlKey: true, isComposing: true });
    expect([onRun.mock.calls.length, view.state.doc.toString()]).toStrictEqual([0, "select 1;"]);
  });
});
