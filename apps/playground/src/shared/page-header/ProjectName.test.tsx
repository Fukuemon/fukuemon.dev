// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ProjectName } from "./ProjectName";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe("ProjectName", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<ProjectName name="Node の HTTP サーバー" />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const name = () =>
    container.querySelector<HTMLButtonElement>("[data-testid=playground-code-project-name]");
  const full = () =>
    container.querySelector<HTMLElement>("[data-testid=playground-code-project-name-full]");
  const open = () => act(() => name()?.click());

  it("名前を押すと全文を出し、もう一度押すと閉じる", () => {
    open();
    expect(full()?.textContent).toBe("Node の HTTP サーバー");
    expect(name()?.getAttribute("aria-expanded")).toBe("true");
    open();
    expect(full()).toBeNull();
    expect(name()?.getAttribute("aria-expanded")).toBe("false");
  });

  it("外を押すと閉じる", () => {
    open();
    act(() => {
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    expect(full()).toBeNull();
  });

  it("全文を押しても閉じない", () => {
    open();
    act(() => {
      full()?.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      full()?.focus();
    });
    expect(full()).not.toBeNull();
  });

  it("Escape キーで閉じ、フォーカスを名前へ戻す", () => {
    open();
    act(() => full()?.focus());
    act(() => {
      full()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(full()).toBeNull();
    expect(document.activeElement).toBe(name());
  });

  it("フォーカスが外へ出ると閉じる", () => {
    const outside = document.createElement("button");
    document.body.append(outside);
    open();
    act(() => outside.focus());
    expect(full()).toBeNull();
    outside.remove();
  });
});
