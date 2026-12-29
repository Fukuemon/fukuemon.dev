import "../../../playground.css";

import { SearchQuery, openSearchPanel, setSearchQuery } from "@codemirror/search";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";

import { codeEditorExtensions } from "../../../shared/code-editor/extensions";
import { lineDiffExtension } from "../../../shared/code-editor/line-diff-extension";

describe("差分のあるエディタの検索の一致", () => {
  let view: EditorView | undefined;

  afterEach(() => {
    view?.destroy();
    view?.dom.remove();
  });

  it("変更した行の上の一致にも下線を引く", () => {
    view = new EditorView({
      parent: document.body,
      state: EditorState.create({
        doc: "const port = 4000;",
        extensions: [
          codeEditorExtensions({ label: "エディタ" }),
          lineDiffExtension("const port = 3000;", () => undefined),
        ],
      }),
    });
    openSearchPanel(view);
    view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: "port" })) });

    const match = view.dom.querySelector(".cm-diffLine-change .cm-searchMatch");
    if (!match) throw new Error("変更した行の上の一致が無い");
    expect(getComputedStyle(match).textDecorationLine).toBe("underline");
  });
});
