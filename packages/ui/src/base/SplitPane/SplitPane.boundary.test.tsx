import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { SplitPane } from "./SplitPane";
import { present } from "../../test/present";

const renderSplit = (boundary?: "line" | "surface") => {
  render(
    <div style={{ height: "400px", width: "400px" }}>
      <SplitPane
        {...(boundary && { boundary })}
        label="一覧の高さ"
        orientation="vertical"
        primary={<p>一覧</p>}
        secondary={<p>詳細</p>}
      />
    </div>,
  );
  const line = present(screen.getByRole("separator").firstElementChild);
  return {
    line: getComputedStyle(line),
    primary: getComputedStyle(present(screen.getByText("一覧").parentElement)),
    secondary: getComputedStyle(present(screen.getByText("詳細").parentElement)),
  };
};

describe("SplitPane の boundary", () => {
  it("surface は、罫を 2px にし、secondary を面の色で塗る", () => {
    const { line, primary, secondary } = renderSplit("surface");
    expect(line.height).toBe("2px");
    expect(secondary.backgroundColor).not.toBe(primary.backgroundColor);
  });

  it("省くと、罫は 1px で、secondary を塗らない", () => {
    const { line, primary, secondary } = renderSplit();
    expect(line.height).toBe("1px");
    expect(secondary.backgroundColor).toBe(primary.backgroundColor);
  });
});
