import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";

import { codeEditorExtensions } from "./extensions";
import { scrollCursorLine } from "./keep-cursor-visible";

const views: EditorView[] = [];

afterEach(() => {
  for (const view of views.splice(0)) {
    view.destroy();
    view.dom.parentElement?.remove();
  }
});

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

const nextFrames = async () => {
  for (let frame = 0; frame < 8; frame += 1) await nextFrame();
};

/** 主のカーソルの段が、エディタの見える範囲に収まるか */
const cursorInView = (view: EditorView) => {
  const { head, assoc } = view.state.selection.main;
  const cursor = view.coordsAtPos(head, assoc < 0 ? -1 : 1);
  const box = view.scrollDOM.getBoundingClientRect();
  return !!cursor && cursor.top >= box.top && cursor.bottom <= box.bottom;
};

/** 長い行の多い文書の末尾の近くにカーソルを置いて作り、製品と同じく続けて送る */
const recreate = () => {
  const parent = document.createElement("div");
  parent.style.cssText = "inline-size: 300px; block-size: 400px";
  document.body.append(parent);
  // constraint: 段の幅の半分を超える語を並べ、文字数からの高さの見積もりを実際より低くする
  const long = `${"w".repeat(20)} `.repeat(4);
  const short = Array.from({ length: 100 }, () => "row");
  const head = [...short, ...Array.from({ length: 100 }, () => long)].join("\n");
  // constraint: 文書の一番下まで送ると CodeMirror が下端を保つので、後ろにも行を置く
  const doc = [head, ...short].join("\n");
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      selection: { anchor: head.length },
      extensions: codeEditorExtensions({ label: "code" }),
    }),
  });
  views.push(view);
  view.focus();
  scrollCursorLine(view);
  return view;
};

describe("scrollCursorLine", () => {
  it("長い行の多い文書の末尾の近くにカーソルを置いて作り直すと、カーソルの段まで送る", async () => {
    const view = recreate();
    await nextFrames();
    expect(view.lineWrapping).toBe(true);
    expect(cursorInView(view)).toBe(true);
  });

  it("測り直しの前に指で送ると、測り直さない", async () => {
    const view = recreate();
    await nextFrame();
    view.dom.dispatchEvent(new Event("touchmove"));
    await nextFrames();
    expect(cursorInView(view)).toBe(false);
  });
});
