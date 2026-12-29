import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";

import { keepCursorVisible } from "./keep-cursor-visible";

const views: EditorView[] = [];

afterEach(() => {
  for (const view of views.splice(0)) {
    view.destroy();
    view.dom.parentElement?.remove();
  }
});

const nextFrames = async () => {
  for (let frame = 0; frame < 4; frame += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};

/** 高さ 400px の面に 100 行のエディタを置き、10 行目にカーソルを置く */
const show = async () => {
  const parent = document.createElement("div");
  parent.style.cssText = "block-size: 400px";
  document.body.append(parent);
  const doc = Array.from({ length: 100 }, (_, line) => `row ${line}`).join("\n");
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [EditorView.theme({ "&": { height: "100%" } }), keepCursorVisible],
    }),
  });
  views.push(view);
  view.dispatch({ selection: { anchor: view.state.doc.line(10).from } });
  await nextFrames();
  return { view, parent };
};

const lower = async (parent: HTMLElement) => {
  parent.style.blockSize = "80px";
  await nextFrames();
};

describe("keepCursorVisible", () => {
  it("フォーカスがあるまま低くなると、カーソルの行まで送る", async () => {
    const { view, parent } = await show();
    view.focus();
    await lower(parent);
    await expect.poll(() => view.scrollDOM.scrollTop).toBeGreaterThan(0);
  });

  it("フォーカスが無いまま低くなると、位置を変えない", async () => {
    const { view, parent } = await show();
    await lower(parent);
    expect(view.scrollDOM.scrollTop).toBe(0);
  });
});
