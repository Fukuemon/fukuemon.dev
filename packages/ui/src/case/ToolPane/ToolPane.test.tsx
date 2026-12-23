import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { tokenColor } from "../../test/token-color";
import { ToolPane } from "./ToolPane";
import { present } from "../../test/present";

describe("ToolPane", () => {
  it("bodyTestId を中身の領域に付け、空の知らせもその中に出す", () => {
    render(
      <ToolPane
        bodyTestId="body"
        state={{ kind: "empty", message: "まだありません。" }}
        title="領域"
        toolbar={<p>帯</p>}
      >
        中身
      </ToolPane>,
    );
    expect(screen.getByTestId("body")).toHaveTextContent("まだありません。");
    expect(screen.getByTestId("body")).not.toHaveTextContent("帯");
  });

  it("領域は位置を指定せず、操作を中身の上の行に置く", () => {
    render(
      <div style={{ display: "flex", height: "10rem" }}>
        <ToolPane actions={<button type="button">開く</button>} title="エディタ">
          <p>中身</p>
        </ToolPane>
      </div>,
    );
    const section = screen.getByRole("region", { name: "エディタ" });
    expect(getComputedStyle(section).position).toBe("static");
    expect(
      getComputedStyle(present(screen.getByRole("button", { name: "開く" }).parentElement))
        .minHeight,
    ).toBe("28px");
  });

  it("sidebar の面は、ペインの面の上の薄い面で塗る", () => {
    render(
      <ToolPane surface="sidebar" title="ファイル">
        <p>中身</p>
      </ToolPane>,
    );
    expect(getComputedStyle(screen.getByRole("region", { name: "ファイル" })).backgroundColor).toBe(
      tokenColor("surface-pane-subtle"),
    );
  });
});
