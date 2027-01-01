import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { SplitPane, type SplitPaneOrientation } from "./SplitPane";
import { present } from "../../test/present";

const cases: {
  orientation: SplitPaneOrientation;
  side: "width" | "height";
  border: "borderInlineStartWidth" | "borderBlockStartWidth";
  grip: [number, number];
}[] = [
  { orientation: "vertical", side: "height", border: "borderBlockStartWidth", grip: [32, 4] },
  { orientation: "horizontal", side: "width", border: "borderInlineStartWidth", grip: [4, 32] },
];

describe("触る端末の SplitPane の boundary", () => {
  it.each(cases)(
    "surface の $orientation は、44px の仕切りを面と違う色の帯にして、つまみを出す",
    ({ orientation, side, border, grip }) => {
      render(
        <div style={{ height: "400px", width: "400px" }}>
          <SplitPane
            boundary="surface"
            label="一覧の大きさ"
            orientation={orientation}
            primary={<p>一覧</p>}
            secondary={<p>詳細</p>}
          />
        </div>,
      );
      const separator = screen.getByRole("separator");
      const band = getComputedStyle(separator);
      const secondary = getComputedStyle(present(screen.getByText("詳細").parentElement));
      const primary = getComputedStyle(present(screen.getByText("一覧").parentElement));
      const gripRect = present(separator.firstElementChild).getBoundingClientRect();
      expect(separator.getBoundingClientRect()[side]).toBe(44);
      expect(band.backgroundColor).not.toBe(primary.backgroundColor);
      expect(band.backgroundColor).not.toBe(secondary.backgroundColor);
      expect(band[border]).toBe("1px");
      expect([gripRect.width, gripRect.height]).toStrictEqual(grip);
    },
  );
});
