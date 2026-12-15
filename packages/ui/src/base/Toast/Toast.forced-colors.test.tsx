import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import {
  canvas,
  FOCUS_RING,
  outlineAfterTab,
  style,
  useForcedColors,
} from "../../test/forced-colors";
import * as stories from "./Toast.stories";

const { Danger } = composeStories(stories);

describe("Toast の forced-colors: active", () => {
  useForcedColors();

  it("影が消えても、背景と違う色の 1px の枠で境界を示す", () => {
    render(<Danger />);
    const toast = screen.getByRole("region");
    expect({
      width: style(toast).borderTopWidth,
      lineStyle: style(toast).borderTopStyle,
      visible: style(toast).borderTopColor !== canvas(),
    }).toStrictEqual({ width: "1px", lineStyle: "solid", visible: true });
  });

  it("Tab のキーでフォーカスを受けると、閉じるボタンにフォーカスの輪が出る", async () => {
    render(<Danger />);
    expect(
      await outlineAfterTab(screen.getByRole("button", { name: "知らせを閉じる" })),
    ).toStrictEqual(FOCUS_RING);
  });
});
