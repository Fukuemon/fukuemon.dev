// @vitest-environment jsdom
import { EditorView } from "@codemirror/view";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDraftFiles } from "../session/save/draft-files.adapter";
import { FileEditor } from "./FileEditor.container";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const emptyRects: DOMRect[] = [];
const emptyRectList: DOMRectList = {
  length: 0,
  item: () => null,
  [Symbol.iterator]: () => emptyRects.values(),
};

describe("FileEditor の起動のきっかけ", () => {
  let container: HTMLDivElement;
  let root: Root;
  let definedGetClientRects = false;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    if (!("getClientRects" in Range.prototype)) {
      Object.defineProperty(Range.prototype, "getClientRects", {
        configurable: true,
        value: () => emptyRectList,
      });
      definedGetClientRects = true;
    }
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    if (definedGetClientRects) {
      Reflect.deleteProperty(Range.prototype, "getClientRects");
      definedGetClientRects = false;
    }
    vi.restoreAllMocks();
  });

  const mount = async (onInteract: () => void) => {
    const draft = createDraftFiles({ "index.js": "console.log(1);\n" });
    await act(async () => {
      root.render(
        <FileEditor files={draft.files} initialText="" onInteract={onInteract} path="index.js" />,
      );
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    const content = container.querySelector<HTMLElement>(".cm-content");
    const scroller = container.querySelector<HTMLElement>(".cm-scroller");
    if (!content || !scroller) throw new Error("エディタの DOM が無い");
    const view = EditorView.findFromDOM(content);
    if (!view) throw new Error("EditorView が無い");
    return { content, scroller, view };
  };

  it("初期読み込み、フォーカス、pointerdown では onInteract を呼ばない", async () => {
    const onInteract = vi.fn();
    const { content, scroller } = await mount(onInteract);

    act(() => {
      content.focus();
      content.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      scroller.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });

    expect(onInteract).not.toHaveBeenCalled();
  });

  it("エディタの中の click で onInteract を呼ぶ", async () => {
    const onInteract = vi.fn();
    const { content, scroller } = await mount(onInteract);

    act(() => {
      content.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const afterContent = onInteract.mock.calls.length;

    act(() => {
      scroller.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect({ afterContent, afterScroller: onInteract.mock.calls.length }).toStrictEqual({
      afterContent: 1,
      afterScroller: 2,
    });
  });

  it("訪問者の入力による docChanged で onInteract を呼ぶ", async () => {
    const onInteract = vi.fn();
    const { view } = await mount(onInteract);

    act(() => {
      view.dispatch({ changes: { from: 0, insert: "const a = 1;\n" } });
    });

    expect(onInteract).toHaveBeenCalledTimes(1);
  });
});
