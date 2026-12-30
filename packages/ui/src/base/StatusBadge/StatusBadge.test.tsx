import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { StatusBadge } from "./StatusBadge";
import * as stories from "./StatusBadge.stories";
import { tokenColor } from "../../test/token-color";

const { Compact, Danger, Success } = composeStories(stories);

describe("StatusBadge", () => {
  it("状態を文字で出し、種類ごとに枠の色を変える", () => {
    render(
      <>
        <Success />
        <Danger />
      </>,
    );
    const success = screen.getByText("200 OK");
    const danger = screen.getByText("500 Internal Server Error");
    expect(getComputedStyle(success).borderColor).not.toBe(getComputedStyle(danger).borderColor);
  });

  it("density を compact にすると、文字を 12 px にする（apps/playground/adr/dense-text-and-targets.md）", () => {
    render(<Compact />);
    expect(getComputedStyle(screen.getByText("200")).fontSize).toBe("12px");
  });

  const renderNeutralOnPane = (density: "default" | "compact") => {
    render(<StatusBadge tone="neutral" label="101" density={density} />);
    const badge = screen.getByText("101");
    return {
      badge,
      background: getComputedStyle(badge).backgroundColor,
      pane: tokenColor("surface-pane"),
      paneSubtle: tokenColor("surface-pane-subtle"),
      subtle: tokenColor("surface-subtle"),
    };
  };

  it.each(["dark", "light"])(
    "%s で compact の neutral の面を surface-pane-subtle にし、ペインの面と違う色にする（packages/ui/design/tokens.md）",
    (theme) => {
      document.documentElement.dataset["theme"] = theme;
      try {
        const { badge, background, pane, paneSubtle } = renderNeutralOnPane("compact");
        expect(getComputedStyle(badge).backgroundColor).toBe(paneSubtle);
        expect({
          isToken: background === paneSubtle,
          differsFromPane: background !== pane,
        }).toStrictEqual({
          isToken: true,
          differsFromPane: true,
        });
      } finally {
        delete document.documentElement.dataset["theme"];
      }
    },
  );

  it.each([
    { theme: "dark", density: "default" },
    { theme: "light", density: "default" },
  ] as const)(
    "$theme で $density の neutral の面は、直す前と同じ surface-subtle の色にする",
    ({ theme, density }) => {
      document.documentElement.dataset["theme"] = theme;
      try {
        const { background, subtle } = renderNeutralOnPane(density);
        expect(background).toBe(subtle);
      } finally {
        delete document.documentElement.dataset["theme"];
      }
    },
  );
});
