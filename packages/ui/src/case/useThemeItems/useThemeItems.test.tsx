// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { useThemeItems } from "./useThemeItems";

afterEach(() => {
  cleanup();
  localStorage.clear();
  delete document.documentElement.dataset["themeSetting"];
  delete document.documentElement.dataset["theme"];
});

const rows = (items: ReturnType<typeof useThemeItems>) =>
  items.map(({ id, label, isChecked }) => [id, label, isChecked]);

describe("useThemeItems", () => {
  it("選んでいないときは「自動」に印を付け、選んだ項目へ印が移って明るさが替わる", () => {
    const { result } = renderHook(() => useThemeItems());
    expect(rows(result.current)).toStrictEqual([
      ["auto", "自動", true],
      ["light", "ライト", false],
      ["dark", "ダーク", false],
    ]);

    act(() => result.current[2]?.onSelect());

    expect(result.current.map((item) => item.isChecked)).toStrictEqual([false, false, true]);
    expect(document.documentElement.dataset["themeSetting"]).toBe("dark");
  });
});
