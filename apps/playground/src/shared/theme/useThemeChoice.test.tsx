// @vitest-environment jsdom
import { changeTheme } from "@fukuemon/ui/color-theme";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { useThemeChoice, useThemedUrl } from "./useThemeChoice";

const storage = () => ({ setItem: () => {} });

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset["themeSetting"];
  delete document.documentElement.dataset["theme"];
});

describe("useThemeChoice", () => {
  it("選んでいないときは undefined で、選ぶと値が替わる", () => {
    const { result } = renderHook(() => useThemeChoice());
    expect(result.current).toBeUndefined();

    act(() => changeTheme(document.documentElement, storage, "dark"));

    expect(result.current).toBe("dark");
  });

  it("保存できない端末で選んだ値も、返す", () => {
    const { result } = renderHook(() => useThemeChoice());
    const broken = () => ({
      setItem: () => {
        throw new Error("quota");
      },
    });

    act(() => changeTheme(document.documentElement, broken, "light"));

    expect(result.current).toBe("light");
  });
});

describe("useThemedUrl", () => {
  it("選んでいないときは URL を変えず、選ぶと theme を付ける", () => {
    const { result } = renderHook(() => useThemedUrl("https://fukuemon.dev/playground"));
    expect(result.current).toBe("https://fukuemon.dev/playground");

    act(() => changeTheme(document.documentElement, storage, "auto"));

    expect(result.current).toBe("https://fukuemon.dev/playground?theme=auto");
  });
});
