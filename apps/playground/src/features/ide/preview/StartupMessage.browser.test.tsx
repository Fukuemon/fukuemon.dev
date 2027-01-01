import "../../../playground.css";

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { StartupMessage } from "./StartupMessage.view";

afterEach(cleanup);

describe("StartupMessage の低いペインでの寸法", () => {
  it.each([
    ["失敗の案内", { kind: "install-failed", timedOut: true }],
    ["起動の段階", { kind: "started" }],
  ] as const)("%sがペインより高くても、ペインの外は送れるようにならない", (_, startup) => {
    render(
      <div
        data-testid="outer"
        style={{ position: "relative", overflow: "auto", width: 280, height: 40 }}
      >
        <div style={{ display: "flex", flexDirection: "column", height: 40 }}>
          <StartupMessage startup={startup} />
        </div>
      </div>,
    );
    const outer = screen.getByTestId("outer");
    const pane = screen.getByTestId("playground-code-booting");
    expect(pane.scrollHeight).toBeGreaterThan(pane.clientHeight);
    expect(outer.scrollHeight).toBeLessThanOrEqual(outer.clientHeight);
  });
});
