import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";

import { lineDiffExtension, setShowRemoved } from "./line-diff-extension";

const views: EditorView[] = [];

afterEach(() => {
  for (const view of views.splice(0)) {
    view.destroy();
    view.dom.parentElement?.remove();
  }
});

const tops = (view: EditorView, selector: string) =>
  [...view.dom.querySelectorAll(selector)].map((element) => element.getBoundingClientRect().top);

const nextFrames = async () => {
  for (let frame = 0; frame < 4; frame += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};

describe("消えた行の左端の印", () => {
  it("1 行目が折り返すと、2 行目の「−」は 2 行目の始めにそろう", async () => {
    const parent = document.createElement("div");
    parent.style.cssText = "inline-size: 300px; block-size: 400px";
    document.body.append(parent);
    const view = new EditorView({
      parent,
      state: EditorState.create({
        doc: "a\nb",
        extensions: [
          EditorView.lineWrapping,
          lineDiffExtension(`a\n${"word ".repeat(30)}\nshort\nb`, () => {}),
        ],
      }),
    });
    views.push(view);
    view.dispatch({ effects: setShowRemoved.of(true) });
    await expect.poll(() => tops(view, ".cm-removedLine").length).toBe(2);
    const [first = 0, second = 0] = tops(view, ".cm-removedLine");
    expect(second - first).toBeGreaterThan(view.defaultLineHeight * 1.5);
    await expect
      .poll(() => Math.abs((tops(view, ".cm-diffRemovedSigns > div")[1] ?? 0) - second))
      .toBeLessThanOrEqual(1);
  });

  it("カーソルの行が描画の範囲より上にあっても、下のまとまりの「−」は消えた行の高さになる", async () => {
    const parent = document.createElement("div");
    parent.style.cssText = "inline-size: 300px; block-size: 400px";
    document.body.append(parent);
    const rows = Array.from({ length: 300 }, (_, line) => `row ${line}`);
    const base = [...rows];
    base.splice(200, 0, "short");
    base.splice(5, 0, "word ".repeat(30));
    const doc = rows.join("\n");
    const view = new EditorView({
      parent,
      state: EditorState.create({
        doc,
        selection: { anchor: doc.indexOf("row 5\n") },
        extensions: [
          EditorView.theme({ "&": { height: "100%" } }),
          EditorView.lineWrapping,
          lineDiffExtension(base.join("\n"), () => {}),
        ],
      }),
    });
    views.push(view);
    view.dispatch({ effects: setShowRemoved.of(true) });
    await expect.poll(() => tops(view, ".cm-removedLine").length).toBe(1);
    view.dispatch({
      effects: EditorView.scrollIntoView(doc.indexOf("row 200\n"), { y: "center" }),
    });
    await expect.poll(() => view.viewport.from).toBeGreaterThan(view.state.selection.main.head);
    await expect.poll(() => tops(view, ".cm-removedLine").length).toBe(2);
    await nextFrames();
    const heights = (selector: string) =>
      [...view.dom.querySelectorAll(selector)].map(
        (element) => element.getBoundingClientRect().height,
      );
    const [, line = 0] = heights(".cm-removedLine");
    expect(heights(".cm-diffRemovedSigns > div")).toHaveLength(1);
    expect(Math.abs((heights(".cm-diffRemovedSigns > div")[0] ?? 0) - line)).toBeLessThanOrEqual(1);
  });
});
