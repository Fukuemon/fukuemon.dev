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
});
