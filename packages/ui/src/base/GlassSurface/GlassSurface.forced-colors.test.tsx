import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { canvas, style, useForcedColors } from "../../test/forced-colors";
import * as stories from "./GlassSurface.stories";

const { Menu } = composeStories(stories);

const canvasText = () => {
  const probe = document.createElement("div");
  probe.style.color = "CanvasText";
  document.body.append(probe);
  const color = style(probe).color;
  probe.remove();
  return color;
};

describe("GlassSurface の forced-colors: active", () => {
  useForcedColors();

  it("背景を Canvas にし、ぼかしと影を外して CanvasText の 1px の枠を引く", () => {
    render(<Menu />);
    const surface = screen.getByText("表示の設定").parentElement?.parentElement;
    expect(surface).not.toBeNull();
    if (!surface) return;
    const computed = style(surface);
    expect({
      backgroundColor: computed.backgroundColor,
      backdropFilter: computed.backdropFilter,
      borderTopWidth: computed.borderTopWidth,
      borderTopColor: computed.borderTopColor,
      boxShadow: computed.boxShadow,
    }).toStrictEqual({
      backgroundColor: canvas(),
      backdropFilter: "none",
      borderTopWidth: "1px",
      borderTopColor: canvasText(),
      boxShadow: "none",
    });
  });
});
