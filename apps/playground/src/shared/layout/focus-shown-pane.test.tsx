// @vitest-environment jsdom
import { PaneTabs, type PaneTabsPlacement } from "@fukuemon/ui";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { focusShownPane } from "./focus-shown-pane";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement;
let root: Root;

const render = (placement: PaneTabsPlacement) =>
  act(() =>
    root.render(
      <>
        <PaneTabs
          items={[{ id: "result", label: "結果", icon: null, content: "結果の中身" }]}
          label="ペイン"
          onSelect={() => undefined}
          placement={placement}
          selectedId="result"
        />
        <button type="button">外</button>
      </>,
    ),
  );

const pane = () => {
  const found = container.querySelector<HTMLElement>("[data-pane]");
  if (!found) throw new Error("面が無い");
  return found;
};
const attributes = () => [
  pane().getAttribute("tabindex"),
  pane().parentElement?.getAttribute("data-focus-ring"),
];
const leave = () => act(() => [...container.querySelectorAll("button")].at(-1)?.focus());

describe("focusShownPane", () => {
  beforeEach(() => {
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("帯のある面は、フォーカスがある間だけフォーカスを受けられること", () => {
    render("bottom");
    expect(attributes()).toStrictEqual([null, null]);
    act(focusShownPane);
    expect(document.activeElement).toBe(pane());
    expect(attributes()).toStrictEqual(["-1", "frame"]);
    leave();
    expect(attributes()).toStrictEqual([null, null]);
  });

  it("帯の無い面の属性は、フォーカスが外れても消さないこと", () => {
    render("none");
    act(focusShownPane);
    leave();
    expect(attributes()).toStrictEqual(["-1", "frame"]);
  });

  it("フォーカスがある間に帯が無くなっても、帯の無い面の属性が残ること", () => {
    render("bottom");
    act(focusShownPane);
    render("none");
    leave();
    expect(attributes()).toStrictEqual(["-1", "frame"]);
  });

  it("フォーカスがある間に帯が戻っても、属性が残り、外れたら消えること", () => {
    render("none");
    act(focusShownPane);
    render("bottom");
    expect(attributes()).toStrictEqual(["-1", "frame"]);
    leave();
    expect(attributes()).toStrictEqual([null, null]);
  });
});
