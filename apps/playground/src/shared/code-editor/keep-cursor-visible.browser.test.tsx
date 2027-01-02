import { EditorSelection, EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";

import { keepCursorVisible, scrollCursorLine } from "./keep-cursor-visible";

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
const show = async (extra: Extension = []) => {
  const parent = document.createElement("div");
  parent.style.cssText = "block-size: 400px";
  document.body.append(parent);
  const doc = Array.from({ length: 100 }, (_, line) => `row ${line}`).join("\n");
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [EditorView.theme({ "&": { height: "100%" } }), keepCursorVisible, extra],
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

  it("横に送った位置は変えない", async () => {
    const { view, parent } = await show();
    view.dispatch({ changes: { from: 0, insert: "x".repeat(400) } });
    await nextFrames();
    view.focus();
    view.scrollDOM.scrollLeft = 300;
    await lower(parent);
    await expect.poll(() => view.scrollDOM.scrollTop).toBeGreaterThan(0);
    expect(view.scrollDOM.scrollLeft).toBe(300);
  });

  it("画面より高く折り返した行では、行の全体でなくカーソルのある段まで送る", async () => {
    const { view, parent } = await show(EditorView.lineWrapping);
    view.dispatch({ changes: { from: 0, insert: "word ".repeat(2000) } });
    view.dispatch({ selection: { anchor: 0 }, scrollIntoView: true });
    await nextFrames();
    view.focus();
    await lower(parent);
    expect(view.scrollDOM.scrollTop).toBe(0);
  });

  /** 主のカーソルの段が、エディタの見える範囲に収まるか */
  const cursorInView = (view: EditorView) => {
    const { head, assoc } = view.state.selection.main;
    const cursor = view.coordsAtPos(head, assoc < 0 ? -1 : 1);
    const box = view.scrollDOM.getBoundingClientRect();
    return !!cursor && cursor.top >= box.top && cursor.bottom <= box.bottom;
  };

  it.each([
    ["途中", 5000],
    ["末尾", 10_000],
  ])("画面より高く折り返した行の%sにカーソルがあると、その段まで送る", async (_, head) => {
    const { view, parent } = await show(EditorView.lineWrapping);
    view.dispatch({ changes: { from: 0, insert: "word ".repeat(2000) } });
    view.dispatch({ selection: { anchor: head }, scrollIntoView: true });
    await nextFrames();
    view.focus();
    view.scrollDOM.scrollTop = 0;
    await nextFrames();
    await lower(parent);
    await expect.poll(() => cursorInView(view)).toBe(true);
  });

  it("段の末尾の折り返し位置にカーソルがあると、次の段でなくその段まで送る", async () => {
    const { view, parent } = await show(EditorView.lineWrapping);
    view.dispatch({ changes: { from: 0, insert: "word ".repeat(2000) } });
    view.dispatch({ selection: { anchor: 0 }, scrollIntoView: true });
    await nextFrames();
    const end = view.moveToLineBoundary(EditorSelection.cursor(0), true);
    expect(end.assoc).toBe(-1);
    view.dispatch({ selection: EditorSelection.create([end]) });
    view.focus();
    view.scrollDOM.scrollTop = view.defaultLineHeight * 4;
    await nextFrames();
    await lower(parent);
    await expect.poll(() => cursorInView(view)).toBe(true);
  });

  it("長い行の多い文書の末尾の近くにカーソルを置いて作り直すと、カーソルの段まで送る", async () => {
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
        extensions: [EditorView.theme({ "&": { height: "100%" } }), EditorView.lineWrapping],
      }),
    });
    views.push(view);
    view.focus();
    scrollCursorLine(view);
    await nextFrames();
    await nextFrames();
    expect(cursorInView(view)).toBe(true);
  });

  it("フォーカスがあるまま高さが 0 になり、違う高さに戻ると、カーソルの行まで送る", async () => {
    const { view, parent } = await show();
    view.focus();
    view.scrollDOM.scrollTop = 1000;
    parent.style.blockSize = "0px";
    await nextFrames();
    parent.style.blockSize = "200px";
    await expect.poll(() => view.scrollDOM.scrollTop).toBeLessThan(1000);
  });

  it("フォーカスがあるまま高さが 0 になり、同じ高さに戻ると、読んでいた位置を変えない", async () => {
    const { view, parent } = await show();
    view.focus();
    view.scrollDOM.scrollTop = 1000;
    parent.style.blockSize = "0px";
    await nextFrames();
    parent.style.blockSize = "400px";
    await nextFrames();
    expect(view.scrollDOM.scrollTop).toBe(1000);
  });
});
