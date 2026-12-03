import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { ToolPane } from "./ToolPane";

describe("ToolPane", () => {
  it("操作を行に置く領域は位置を指定せず、親の包みが内側に引くフォーカスの輪を面で隠さない（ADR-0091）", () => {
    render(
      <div className="flex h-40 focus-ring-inset *:flex-1">
        <ToolPane actions={<button type="button">開く</button>} title="エディタ">
          <p>中身</p>
        </ToolPane>
      </div>,
    );
    const section = screen.getByRole("region", { name: "エディタ" });
    expect(getComputedStyle(section).position).toBe("static");
    expect(screen.getByRole("button", { name: "開く" }).parentElement).toHaveClass("min-h-7");
  });

  it("操作を重ねる領域だけ、操作の基準にするために位置を指定し、操作を右上に重ねる", () => {
    render(
      <ToolPane
        actions={<button type="button">足す</button>}
        actionsPlacement="overlay"
        title="端末"
      >
        <p>中身</p>
      </ToolPane>,
    );
    const section = screen.getByRole("region", { name: "端末" });
    expect(getComputedStyle(section).position).toBe("relative");
    const actions = screen.getByRole("button", { name: "足す" }).parentElement;
    expect(actions && getComputedStyle(actions).position).toBe("absolute");
  });

  it("sidebar の面は、地の色で塗る", () => {
    render(
      <ToolPane surface="sidebar" title="ファイル">
        <p>中身</p>
      </ToolPane>,
    );
    expect(screen.getByRole("region", { name: "ファイル" })).toHaveClass("bg-surface-ground");
  });
});
