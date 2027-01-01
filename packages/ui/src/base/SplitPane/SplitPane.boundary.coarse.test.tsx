import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { SplitPane } from "./SplitPane";
import { present } from "../../test/present";

describe("触る端末の SplitPane の boundary", () => {
  it("surface は、44px の仕切りを面と違う色の帯にして、つまみを出す", () => {
    render(
      <div style={{ height: "400px", width: "400px" }}>
        <SplitPane
          boundary="surface"
          label="一覧の高さ"
          orientation="vertical"
          primary={<p>一覧</p>}
          secondary={<p>詳細</p>}
        />
      </div>,
    );
    const separator = screen.getByRole("separator");
    const band = getComputedStyle(separator);
    const secondary = getComputedStyle(present(screen.getByText("詳細").parentElement));
    const primary = getComputedStyle(present(screen.getByText("一覧").parentElement));
    const grip = present(separator.firstElementChild).getBoundingClientRect();
    expect(separator.getBoundingClientRect().height).toBe(44);
    expect(band.backgroundColor).not.toBe(primary.backgroundColor);
    expect(band.backgroundColor).not.toBe(secondary.backgroundColor);
    expect(band.borderBlockStartWidth).toBe("1px");
    expect([grip.width, grip.height]).toStrictEqual([32, 4]);
  });
});
