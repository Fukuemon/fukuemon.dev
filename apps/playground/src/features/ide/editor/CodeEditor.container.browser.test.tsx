import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { type EditorStates, EditorStatesContext } from "../../../shared/code-editor/editor-states";
import { CodeEditor } from "./CodeEditor.container";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const nextFrames = async () => {
  for (let frame = 0; frame < 4; frame += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};

/** 100 行の 40 行目にカーソルを置いた状態を保ち、高さ 120px の面にエディタを作る。高さは作った後に変えない */
const show = async (focusOnMount: boolean) => {
  const doc = Array.from({ length: 100 }, (_, line) => `row ${line}`).join("\n");
  const kept = EditorState.create({ doc });
  const saved: EditorStates = new Map([
    ["a.ts", kept.update({ selection: { anchor: kept.doc.line(40).from } }).state],
  ]);
  const { container } = render(
    <EditorStatesContext value={saved}>
      <div style={{ blockSize: "120px", display: "flex", flexDirection: "column" }}>
        <CodeEditor focusOnMount={focusOnMount} initialText="" label="a.ts" stateKey="a.ts" />
      </div>
    </EditorStatesContext>,
  );
  await nextFrames();
  const element = container.querySelector<HTMLElement>(".cm-editor");
  const view = element && EditorView.findFromDOM(element);
  if (!view) throw new Error("エディタが無い");
  return view;
};

const lineInView = (view: EditorView) => {
  const scroller = view.scrollDOM.getBoundingClientRect();
  const line = view.dom.querySelector(".cm-activeLine")?.getBoundingClientRect();
  return line !== undefined && line.top >= scroller.top && line.bottom <= scroller.bottom;
};

describe("CodeEditor の作り直し", () => {
  it("フォーカスを引き継ぐと、高さが変わらなくても、カーソルの行まで送る", async () => {
    const view = await show(true);
    expect(view.hasFocus).toBe(true);
    await expect.poll(() => lineInView(view)).toBe(true);
  });

  it("フォーカスを引き継がないと、フォーカスも表示の位置も変えない", async () => {
    const view = await show(false);
    expect(view.hasFocus).toBe(false);
    expect(view.scrollDOM.scrollTop).toBe(0);
  });
});

describe("単独の画面の CodeEditor", () => {
  it("別の窓を使っている間に外しても、フォーカスを持っていたことを知らせる", () => {
    const onRemoveFocused = vi.fn();
    const { container, unmount } = render(
      <CodeEditor initialText="" label="a.ts" onRemoveFocused={onRemoveFocused} />,
    );
    act(() => container.querySelector<HTMLElement>(".cm-content")?.focus());
    vi.spyOn(document, "hasFocus").mockReturnValue(false);

    unmount();

    expect(onRemoveFocused).toHaveBeenCalledOnce();
  });
});
