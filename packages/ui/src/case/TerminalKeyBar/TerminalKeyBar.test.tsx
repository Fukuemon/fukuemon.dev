import { composeStories } from "@storybook/react-vite";
import { fireEvent, render, screen } from "@testing-library/react";
import { fn } from "storybook/test";
import { describe, expect, it } from "vite-plus/test";

import { tokenColor } from "../../test/token-color";
import * as stories from "./TerminalKeyBar.stories";

const { Default, Modifiers, PasteFailed, WithoutPaste, TouchOnly } = composeStories(stories);

describe("TerminalKeyBar", () => {
  it("「選択」と「貼り付け」を左端に置き、続けて修飾のキー、Enter、⌫、Tab、Esc、矢印、記号を並べる", () => {
    render(<Default />);
    const names = screen
      .getAllByRole("button")
      .map((button) => button.getAttribute("aria-label") ?? button.textContent);
    expect(names).toEqual([
      "選択",
      "貼り付け",
      "Ctrl",
      "Alt",
      "Shift",
      "Enter",
      "後ろの 1 文字を消す",
      "Tab",
      "Esc",
      "上の矢印",
      "下の矢印",
      "左の矢印",
      "右の矢印",
      "|",
      "/",
      "~",
      "-",
    ]);
  });

  it("キーを押すと、押したキーを渡す", () => {
    const onKey = fn();
    render(<Default onKey={onKey} />);
    fireEvent.click(screen.getByRole("button", { name: "上の矢印" }));
    fireEvent.click(screen.getByRole("button", { name: "Esc" }));
    fireEvent.click(screen.getByRole("button", { name: "後ろの 1 文字を消す" }));
    expect(onKey.mock.calls).toEqual([["ArrowUp"], ["Escape"], ["Backspace"]]);
  });

  it.each(["Ctrl", "Alt", "Shift"])("%s は押すたびに押した状態を切り替える", (name) => {
    render(<Default />);
    const key = screen.getByRole("button", { name });
    expect(key).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(key);
    expect(key).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(key);
    expect(key).toHaveAttribute("aria-pressed", "false");
  });

  it("修飾のキーは、ほかの修飾のキーと重ねて立てられる", () => {
    const onModifiersChange = fn();
    render(<Modifiers onModifiersChange={onModifiersChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Shift" }));
    expect(onModifiersChange).toHaveBeenCalledWith({ ctrl: true, alt: true, shift: true });
  });

  it("押した修飾のキーは、背景を主の色の薄い面にする", () => {
    render(<Modifiers />);
    const background = (name: string) =>
      getComputedStyle(screen.getByRole("button", { name })).backgroundColor;
    expect(background("Ctrl")).toBe(tokenColor("primary-surface"));
    expect(background("Alt")).toBe(tokenColor("primary-surface"));
    expect(background("Shift")).not.toBe(tokenColor("primary-surface"));
  });

  it("押したときの既定の動きを止め、フォーカスを端末に残す", () => {
    render(<Default />);
    expect(fireEvent.pointerDown(screen.getByRole("button", { name: "選択" }))).toBe(false);
    expect(fireEvent.mouseDown(screen.getByRole("button", { name: "Tab" }))).toBe(false);
  });

  it("失敗の文を、行の上に知らせとして出す", () => {
    render(<PasteFailed />);
    expect(screen.getByRole("alert")).toHaveTextContent("貼り付けられませんでした");
  });

  it("onPaste を渡さないと、「貼り付け」を出さない", () => {
    render(<WithoutPaste />);
    expect(screen.queryByRole("button", { name: "貼り付け" })).toBeNull();
  });

  it("touchOnly のときは、マウスで操作する端末では出さない", () => {
    render(<TouchOnly testIds={{ bar: "bar" }} />);
    expect(screen.getByTestId("bar")).not.toBeVisible();
  });

  it("marks を渡すと testIds と同じ要素に目印を付け、渡さないと付けない", () => {
    const keys = ["bar", "select", "paste", "ctrl", "alt", "shift", "message"] as const;
    const testIds = Object.fromEntries(keys.map((key) => [key, key]));
    const marks = Object.fromEntries(
      keys.map((key) => [key, { "data-element": key, "data-kind": "操作" as const }]),
    );
    const { container, rerender } = render(<PasteFailed marks={marks} testIds={testIds} />);
    for (const key of keys) {
      expect(screen.getByTestId(key)).toHaveAttribute("data-element", key);
      expect(screen.getByTestId(key)).toHaveAttribute("data-kind", "操作");
    }

    rerender(<PasteFailed testIds={testIds} />);
    expect(container.querySelector("[data-element], [data-kind], [data-repeat]")).toBeNull();
  });
});
