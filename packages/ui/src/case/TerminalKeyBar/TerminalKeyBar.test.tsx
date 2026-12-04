import { composeStories } from "@storybook/react-vite";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import * as stories from "./TerminalKeyBar.stories";

const { Default, Ctrl, PasteFailed, WithoutPaste, TouchOnly } = composeStories(stories);

describe("TerminalKeyBar", () => {
  it("「選択」と「貼り付け」を左端に置き、続けて Esc、Tab、Ctrl、矢印、記号を並べる", () => {
    render(<Default />);
    const names = screen
      .getAllByRole("button")
      .map((button) => button.getAttribute("aria-label") ?? button.textContent);
    expect(names).toEqual([
      "選択",
      "貼り付け",
      "Esc",
      "Tab",
      "Ctrl",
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
    const onKey = vi.fn();
    render(<Default onKey={onKey} />);
    fireEvent.click(screen.getByRole("button", { name: "上の矢印" }));
    fireEvent.click(screen.getByRole("button", { name: "Esc" }));
    expect(onKey.mock.calls).toEqual([["ArrowUp"], ["Escape"]]);
  });

  it("Ctrl は押すたびに押した状態を切り替える", () => {
    render(<Default />);
    const ctrl = screen.getByRole("button", { name: "Ctrl" });
    expect(ctrl).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(ctrl);
    expect(ctrl).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(ctrl);
    expect(ctrl).toHaveAttribute("aria-pressed", "false");
  });

  it("Ctrl を押した後は、背景を主の色の薄い面にする", () => {
    render(<Ctrl />);
    expect(screen.getByRole("button", { name: "Ctrl" })).toHaveClass("bg-primary-surface");
  });

  it("押したときの既定の動きを止め、フォーカスを端末に残す", () => {
    render(<Default />);
    const toolbar = screen.getByRole("toolbar", { name: "補助のキー" });
    expect(fireEvent.pointerDown(toolbar)).toBe(false);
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
});
