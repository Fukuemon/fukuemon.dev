import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser/context";

import {
  canvas,
  FOCUS_RING,
  outlineAfterTab,
  style,
  useForcedColors,
} from "../../test/forced-colors";
import * as stories from "./LinkRow.stories";

const { Default } = composeStories(stories);

describe("LinkRow の forced-colors: active", () => {
  useForcedColors();

  it("下の罫を背景と違う色の 1px で引く", () => {
    render(<Default />);
    const row = style(screen.getByRole("link"));
    expect(row.borderBottomWidth).toBe("1px");
    expect(row.borderBottomColor).not.toBe(canvas());
  });

  it("hover で名前に 2px の下線を引く", async () => {
    render(<Default />);
    const title = screen.getByText("React（Vite）");
    expect(style(title).textDecorationLine).toBe("none");
    await userEvent.hover(screen.getByRole("link"));
    await expect.poll(() => style(title).textDecorationLine).toBe("underline");
    expect(style(title).textDecorationThickness).toBe("2px");
  });

  it("フォーカスの輪を引く", async () => {
    render(<Default />);
    expect(await outlineAfterTab(screen.getByRole("link"))).toStrictEqual(FOCUS_RING);
  });
});
