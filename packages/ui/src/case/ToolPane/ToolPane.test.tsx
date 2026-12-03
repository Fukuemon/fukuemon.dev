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

  it("操作を重ねる領域だけ、位置を指定し、操作を右上に重ねる。読み上げと Tab のキーの順は中身の後にする", () => {
    render(
      <ToolPane
        actions={<button type="button">足す</button>}
        actionsPlacement="overlay"
        title="端末"
      >
        <button type="button">シェル</button>
      </ToolPane>,
    );
    const section = screen.getByRole("region", { name: "端末" });
    expect(getComputedStyle(section).position).toBe("relative");
    const add = screen.getByRole("button", { name: "足す" });
    expect(add.parentElement && getComputedStyle(add.parentElement).position).toBe("absolute");
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toStrictEqual([
      "シェル",
      "足す",
    ]);
  });

  it("重ねる操作は、読み込み中とエラーのときは出さない", () => {
    const { rerender } = render(
      <ToolPane
        actions={<button type="button">足す</button>}
        actionsPlacement="overlay"
        state={{ kind: "loading", label: "起動しています" }}
        title="端末"
      >
        <p>中身</p>
      </ToolPane>,
    );
    expect(screen.queryByRole("button", { name: "足す" })).toBeNull();
    rerender(
      <ToolPane
        actions={<button type="button">足す</button>}
        actionsPlacement="overlay"
        state={{ kind: "error", title: "開けません", message: "失敗した" }}
        title="端末"
      >
        <p>中身</p>
      </ToolPane>,
    );
    expect(screen.queryByRole("button", { name: "足す" })).toBeNull();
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
