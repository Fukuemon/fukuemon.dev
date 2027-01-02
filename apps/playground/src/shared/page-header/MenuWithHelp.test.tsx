// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MenuWithHelp } from "./MenuWithHelp";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const press = (id: string) => act(async () => fireEvent.click(screen.getByTestId(id)));

describe("MenuWithHelp の説明", () => {
  it.each([
    ["面より高い", 300, 0],
    ["面に収まる", 200, -1],
  ])("中身が%sときの tabIndex を決める", async (_, scrollHeight, tabIndex) => {
    // constraint: jsdom は大きさを測らないので、返す値を差し替える
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(scrollHeight);
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(200);
    render(<MenuWithHelp hasHelp helpLines={["説明"]} items={[]} />);
    await press("playground-code-menu");
    await press("playground-code-menu-help");

    expect(screen.getByTestId("playground-code-help-text").tabIndex).toBe(tabIndex);
  });
});
