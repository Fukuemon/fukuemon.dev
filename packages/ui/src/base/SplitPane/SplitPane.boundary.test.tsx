import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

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
      <span data-testid="border-field" style={{ color: "var(--app-color-border-field)" }} />
    </div>,
  );
  const separator = screen.getByRole("separator");
  return {
    separator,
    line: getComputedStyle(present(separator.firstElementChild)),
    borderField: getComputedStyle(screen.getByTestId("border-field")).color,
    primary: getComputedStyle(present(screen.getByText("一覧").parentElement)),
    secondary: getComputedStyle(present(screen.getByText("詳細").parentElement)),
  };
};

describe("SplitPane の boundary", () => {
  it("surface は、罫を濃い色の 1px にし、載せると 2px にして、secondary を面の色で塗る", async () => {
    const { separator, line, borderField, primary, secondary } = renderSplit("surface");
    await userEvent.unhover(separator);
    expect(line.height).toBe("1px");
    await expect.poll(() => line.backgroundColor).toBe(borderField);
    expect(secondary.backgroundColor).not.toBe(primary.backgroundColor);
    await userEvent.hover(separator);
    await expect.poll(() => line.height).toBe("2px");
  });

  it("省くと、罫は濃い色にせず 1px で、secondary を塗らない", () => {
    const { line, borderField, primary, secondary } = renderSplit();
    expect(line.height).toBe("1px");
    expect(line.backgroundColor).not.toBe(borderField);
    expect(secondary.backgroundColor).toBe(primary.backgroundColor);
  });
});
