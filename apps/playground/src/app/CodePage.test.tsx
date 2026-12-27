// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CodePage } from "./CodePage";

const { opened } = vi.hoisted((): { opened: string[] } => ({ opened: [] }));

vi.mock("./open", () => ({
  createScreenOpener: ({ embedded = false }: { embedded?: boolean } = {}) => {
    const screen = Promise.resolve({ kind: "failed", embedId: "", reason: "not-found" });
    return () => {
      opened.push(embedded ? "embedded" : "standalone");
      return screen;
    };
  },
}));

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
  opened.length = 0;
});

describe("CodePage", () => {
  it.each([
    ["embedded", true],
    ["standalone", false],
  ])("%s の画面は、同じ種類の開き方で開く", async (kind, embedded) => {
    await act(async () => {
      render(<CodePage embedded={embedded} search="" />);
    });

    expect([...new Set(opened)]).toStrictEqual([kind]);
  });
});
