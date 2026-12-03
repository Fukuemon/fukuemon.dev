// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useEditorFocusOrigin } from "./useEditorFocusOrigin";

// React の act を、テストの外の環境で使えるようにする
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function Frame() {
  const focusOrigin = useEditorFocusOrigin();
  return (
    <div>
      <button type="button">ファイル</button>
      <div data-testid="frame" {...focusOrigin}>
        <div className="cm-editor">
          <textarea aria-label="コード" className="cm-content" data-testid="editor" />
          <input aria-label="検索" data-testid="search" />
        </div>
      </div>
    </div>
  );
}

describe("useEditorFocusOrigin", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<Frame />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const byTestId = (id: string) =>
    container.querySelector<HTMLElement>(`[data-testid="${id}"]`) as HTMLElement;
  const origin = () => byTestId("frame").dataset.editorFocus;
  const press = (element: HTMLElement) =>
    element.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  const key = (key: string) =>
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));

  it("押してエディタに入ったときは pointer、キーで入ったときは keyboard にする", () => {
    const button = container.querySelector("button") as HTMLButtonElement;
    act(() => {
      press(byTestId("editor"));
      byTestId("editor").focus();
    });
    expect(origin()).toBe("pointer");
    act(() => {
      button.focus();
      key("Tab");
      byTestId("editor").focus();
    });
    expect(origin()).toBe("keyboard");
  });

  it("押して入った後にキーを打っても、輪を出す側に変えない", () => {
    act(() => {
      press(byTestId("editor"));
      byTestId("editor").focus();
      key("a");
    });
    expect(origin()).toBe("pointer");
  });

  it("エディタの中でフォーカスが動いたときは、入ったときの控えを残す", () => {
    act(() => {
      press(byTestId("editor"));
      byTestId("editor").focus();
      key("Escape");
      byTestId("search").focus();
      byTestId("editor").focus();
    });
    expect(origin()).toBe("pointer");
  });
});
