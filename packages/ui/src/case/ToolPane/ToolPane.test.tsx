import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { ToolPane } from "./ToolPane";

describe("ToolPane", () => {
  it("領域は位置を指定せず、操作を中身の上の行に置く", () => {
    render(
      <div className="flex h-40 *:flex-1">
        <ToolPane actions={<button type="button">開く</button>} title="エディタ">
          <p>中身</p>
        </ToolPane>
      </div>,
    );
    const section = screen.getByRole("region", { name: "エディタ" });
    expect(getComputedStyle(section).position).toBe("static");
    expect(screen.getByRole("button", { name: "開く" }).parentElement).toHaveClass("min-h-7");
  });

  it("sidebar の面は、ペインの面の上の薄い面で塗る", () => {
    render(
      <ToolPane surface="sidebar" title="ファイル">
        <p>中身</p>
      </ToolPane>,
    );
    expect(screen.getByRole("region", { name: "ファイル" })).toHaveClass("bg-surface-pane-subtle");
  });
});
