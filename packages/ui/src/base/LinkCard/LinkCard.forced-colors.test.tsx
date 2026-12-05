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
import * as stories from "./LinkCard.stories";

const { Default } = composeStories(stories);

describe("LinkCard の forced-colors: active", () => {
  useForcedColors();

  it("枠を背景と違う色の 1px で引く", () => {
    render(<Default />);
    const card = style(screen.getByRole("link"));
    expect(card.borderTopWidth).toBe("1px");
    expect(card.borderTopColor).not.toBe(canvas());
  });

  it("技術の名前のラベルの枠を背景と違う色で引く", () => {
    render(<Default />);
    const label = style(screen.getByText("Vite"));
    expect(label.borderTopWidth).toBe("1px");
    expect(label.borderTopColor).not.toBe(canvas());
  });

  it("hover を面の色だけで表さず、題に 2px の下線を引く", async () => {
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
