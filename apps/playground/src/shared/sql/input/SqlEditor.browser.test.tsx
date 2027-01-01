import { undo } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { act, cleanup, render } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CarriedSqlFocusContext, createCarriedFocus } from "../../code-editor/carried-focus";
import type { EditorStates } from "../../code-editor/editor-states";
import { SqlEditor } from "./SqlEditor";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const nextFrames = async () => {
  for (let frame = 0; frame < 4; frame += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};

/** 100 行の 40 行目にカーソルを置いた状態を保ち、高さ 120px の面に入力欄を作る。高さは作った後に変えない */
const show = async (carried: boolean) => {
  const doc = Array.from({ length: 100 }, (_, line) => `-- row ${line}`).join("\n");
  const kept = EditorState.create({ doc });
  const states: EditorStates = new Map([
    ["query", kept.update({ selection: { anchor: kept.doc.line(40).from } }).state],
  ]);
  const focus = createCarriedFocus();
  focus.set(carried);
  const { container } = render(
    <CarriedSqlFocusContext value={focus}>
      <div style={{ blockSize: "120px", display: "flex", flexDirection: "column" }}>
        <SqlEditor editorStates={states} onChange={() => {}} onRun={() => {}} value={doc} />
      </div>
    </CarriedSqlFocusContext>,
  );
  await nextFrames();
  const element = container.querySelector<HTMLElement>(".cm-editor");
  const view = element && EditorView.findFromDOM(element);
  if (!view) throw new Error("入力欄が無い");
  return { view, focus };
};

const lineInView = (view: EditorView) => {
  const scroller = view.scrollDOM.getBoundingClientRect();
  const line = view.dom.querySelector(".cm-activeLine")?.getBoundingClientRect();
  return line !== undefined && line.top >= scroller.top && line.bottom <= scroller.bottom;
};

describe("SqlEditor の確定と取り消し", () => {
  const mount = () => {
    const states: EditorStates = new Map();
    const element = (props: {
      value: string;
      pending: boolean;
      resets: number;
      commits: number;
    }) => <SqlEditor editorStates={states} onChange={() => {}} onRun={() => {}} {...props} />;
    const viewOf = (container: HTMLElement) => {
      const found = container.querySelector<HTMLElement>(".cm-editor");
      const view = found && EditorView.findFromDOM(found);
      if (!view) throw new Error("入力欄が無い");
      return view;
    };
    return { states, element, viewOf };
  };
  const type = (view: EditorView, text: string) =>
    view.dispatch({
      changes: { from: view.state.doc.length, insert: text },
      selection: { anchor: view.state.doc.length + text.length },
      userEvent: "input.type",
    });

  it("確定の途中に作った入力欄は、確定した後の元に戻す操作で、戻す前の SQL を出さない", () => {
    const { element, viewOf } = mount();
    const before = render(element({ value: "select 1;", pending: false, resets: 0, commits: 0 }));
    type(viewOf(before.container), " -- old");
    before.unmount();

    const during = render(element({ value: "select 2;", pending: true, resets: 1, commits: 0 }));
    during.rerender(element({ value: "select 2;", pending: false, resets: 1, commits: 1 }));
    const view = viewOf(during.container);
    undo(view);

    expect(view.state.doc.toString()).toBe("select 2;");
  });

  it("取り消した後の元に戻す操作は、確定待ちの前の履歴とカーソルに戻る", () => {
    const { element, viewOf } = mount();
    const editor = render(element({ value: "select 1;", pending: false, resets: 0, commits: 0 }));
    const view = () => viewOf(editor.container);
    type(view(), " -- old");
    view().dispatch({ selection: { anchor: 3 } });
    const value = "select 1; -- old";

    editor.rerender(element({ value: "select 2;", pending: true, resets: 0, commits: 0 }));
    type(view(), " -- pending");
    editor.rerender(element({ value, pending: false, resets: 0, commits: 0 }));

    expect(view().state.doc.toString()).toBe(value);
    expect(view().state.selection.main.head).toBe(3);
    undo(view());
    expect(view().state.doc.toString()).toBe("select 1;");
  });
});

describe("SqlEditor の作り直し", () => {
  it("フォーカスを引き継ぐと、高さが変わらなくても、カーソルの行まで送り、印を下ろす", async () => {
    const { view, focus } = await show(true);
    expect(view.hasFocus).toBe(true);
    await expect.poll(() => lineInView(view)).toBe(true);
    expect(focus.get()).toBe(false);
  });

  it("フォーカスを引き継がないと、フォーカスも表示の位置も変えない", async () => {
    const { view } = await show(false);
    expect(view.hasFocus).toBe(false);
    expect(view.scrollDOM.scrollTop).toBe(0);
  });

  it("フォーカスを持ったまま隠して、後で出し直しても、フォーカスを移さない", async () => {
    const focus = createCarriedFocus();
    const tree = (mode: "visible" | "hidden") => (
      <CarriedSqlFocusContext value={focus}>
        <Activity mode={mode}>
          <SqlEditor onChange={() => {}} onRun={() => {}} value="SELECT 1;" />
        </Activity>
      </CarriedSqlFocusContext>
    );
    const { container, rerender } = render(tree("visible"));
    const content = () => container.querySelector<HTMLElement>(".cm-content");
    act(() => content()?.focus());
    expect(document.activeElement).toBe(content());

    rerender(tree("hidden"));
    await nextFrames();
    rerender(tree("visible"));
    await nextFrames();

    expect(content()).not.toBeNull();
    expect(document.activeElement).not.toBe(content());
  });

  it("単独の画面では、別の窓を使っている間に作り直しても、次の入力欄にフォーカスを移す", async () => {
    const focus = createCarriedFocus();
    const tree = (key: string) => (
      <CarriedSqlFocusContext value={focus}>
        <SqlEditor key={key} onChange={() => {}} onRun={() => {}} value="SELECT 1;" />
      </CarriedSqlFocusContext>
    );
    const { container, rerender } = render(tree("before"));
    const content = () => container.querySelector<HTMLElement>(".cm-content");
    const before = content();
    act(() => before?.focus());
    vi.spyOn(document, "hasFocus").mockReturnValue(false);

    rerender(tree("after"));
    await nextFrames();

    expect(content()).not.toBe(before);
    expect(document.activeElement).toBe(content());
  });
});
