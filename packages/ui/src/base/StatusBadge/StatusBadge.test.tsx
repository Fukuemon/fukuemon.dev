import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { StatusBadge } from "./StatusBadge";
import * as stories from "./StatusBadge.stories";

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
    render(
      <div className="bg-surface-pane" data-testid="pane">
        <span className="bg-surface-pane-subtle" data-testid="pane-subtle" />
        <span className="bg-surface-subtle" data-testid="subtle" />
        <StatusBadge tone="neutral" label="101" density={density} />
      </div>,
    );
    const backgroundOf = (testId: string) =>
      getComputedStyle(screen.getByTestId(testId)).backgroundColor;
    const badge = screen.getByText("101");
    return {
      badge,
      background: getComputedStyle(badge).backgroundColor,
      pane: backgroundOf("pane"),
      paneSubtle: backgroundOf("pane-subtle"),
      subtle: backgroundOf("subtle"),
    };
  };

  it("dark で compact の neutral の面を surface-pane-subtle にし、ペインの面と違う色にする（packages/ui/design/tokens.md）", () => {
    document.documentElement.dataset.theme = "dark";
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
      delete document.documentElement.dataset.theme;
    }
  });

  it.each([
    { theme: "light", density: "compact", surfaceClass: "bg-surface-pane-subtle" },
    { theme: "dark", density: "default", surfaceClass: "bg-surface-subtle" },
    { theme: "light", density: "default", surfaceClass: "bg-surface-subtle" },
  ] as const)(
    "$theme で $density の neutral の面は $surfaceClass で、直す前と同じ surface-subtle の色にする",
    ({ theme, density, surfaceClass }) => {
      document.documentElement.dataset.theme = theme;
      try {
        const { background, paneSubtle, subtle } = renderNeutralOnPane(density);
        expect(background).toBe(surfaceClass === "bg-surface-pane-subtle" ? paneSubtle : subtle);
        expect(background).toBe(subtle);
      } finally {
        delete document.documentElement.dataset.theme;
      }
    },
  );
});
