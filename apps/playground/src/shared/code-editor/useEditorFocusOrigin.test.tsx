// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useEditorFocusOrigin } from "./useEditorFocusOrigin";
import { htmlElement } from "../lib/present.logic";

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
        <button type="button">ヘルプ</button>
      </div>
    </div>
  );
}

// 最後の入力はモジュールの変数に控え、テストの間で残る。入力が無い状態を確かめるテストを先頭に置き、ほかのテストは入力を送ってから始める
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
    vi.restoreAllMocks();
  });

  const byTestId = (id: string) =>
    htmlElement(container.querySelector<HTMLElement>(`[data-testid="${id}"]`));
  const button = (name: string) =>
    htmlElement(
      [...container.querySelectorAll("button")].find((element) => element.textContent === name),
    );
  const origin = () => byTestId("frame").dataset["editorFocus"];
  const press = (element: HTMLElement) =>
    element.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  const key = (name: string) =>
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key: name, bubbles: true }),
    );
  const enterByKey = () => {
    button("ファイル").focus();
    key("Tab");
    byTestId("editor").focus();
  };

  it("入力が無いうちにエディタへ移したフォーカス（開いた直後）では、輪を引かない", () => {
    expect(origin()).toBe("pointer");
    act(() => byTestId("editor").focus());
    expect(origin()).toBe("pointer");
  });

  it("押してエディタに入ったときは pointer、キーで入ったときは keyboard にする", () => {
    act(() => {
      press(byTestId("editor"));
      byTestId("editor").focus();
    });
    expect(origin()).toBe("pointer");
    act(enterByKey);
    expect(origin()).toBe("keyboard");
  });

  it("押して入った後にキーを打っても、輪を引く側に変えない", () => {
    act(() => {
      press(byTestId("editor"));
      byTestId("editor").focus();
      key("a");
    });
    expect(origin()).toBe("pointer");
  });

  it("キーで入った後にエディタの中を押すと、輪を消す", () => {
    act(enterByKey);
    expect(origin()).toBe("keyboard");
    act(() => {
      press(byTestId("editor"));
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

  it("包みの中のエディタの外の要素へ移っても、控えを変えない", () => {
    act(enterByKey);
    act(() => {
      press(button("ヘルプ"));
      button("ヘルプ").focus();
    });
    expect(origin()).toBe("keyboard");
  });

  it("ほかのタブやウィンドウから戻ったときは、入ったときの控えを保つ", () => {
    const hasFocus = vi.spyOn(document, "hasFocus");
    act(() => {
      press(byTestId("editor"));
      byTestId("editor").focus();
      key("a");
      hasFocus.mockReturnValue(false);
      byTestId("editor").blur();
      hasFocus.mockReturnValue(true);
      byTestId("editor").focus();
    });
    expect(origin()).toBe("pointer");
    act(enterByKey);
    act(() => {
      hasFocus.mockReturnValue(false);
      byTestId("editor").blur();
      hasFocus.mockReturnValue(true);
      press(document.body);
      byTestId("editor").focus();
    });
    expect(origin()).toBe("keyboard");
  });

  it("ウィンドウを離れている間にフォーカスがエディタの外へ移ったら、次にキーで入ったときは輪を引く", () => {
    const hasFocus = vi.spyOn(document, "hasFocus");
    act(() => {
      press(byTestId("editor"));
      byTestId("editor").focus();
      key("a");
      hasFocus.mockReturnValue(false);
      byTestId("editor").blur();
      hasFocus.mockReturnValue(true);
      button("ファイル").focus();
    });
    act(enterByKey);
    expect(origin()).toBe("keyboard");
  });

  it("ウィンドウを離れた後にフォーカスがエディタの外を通って body に落ちても、次にキーで入ったときは輪を引く", () => {
    const hasFocus = vi.spyOn(document, "hasFocus");
    act(() => {
      press(byTestId("editor"));
      byTestId("editor").focus();
      key("a");
      hasFocus.mockReturnValue(false);
      byTestId("editor").blur();
      hasFocus.mockReturnValue(true);
      button("ファイル").focus();
      button("ファイル").blur();
      key("Tab");
      byTestId("editor").focus();
    });
    expect(origin()).toBe("keyboard");
  });

  it("フォーカスが無くなっても、ウィンドウを離れていなければ、次に入ったときに決め直す", () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    act(() => {
      press(byTestId("editor"));
      byTestId("editor").focus();
      byTestId("editor").blur();
      key("Tab");
      byTestId("editor").focus();
    });
    expect(origin()).toBe("keyboard");
  });
});
