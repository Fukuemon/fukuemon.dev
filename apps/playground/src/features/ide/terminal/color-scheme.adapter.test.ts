import { THEME_CHANGE } from "@fukuemon/ui/color-theme";
import { afterEach, describe, expect, it, vi } from "vitest";

import { colorScheme } from "./color-scheme.adapter";

describe("colorScheme", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const stub = (matches: boolean) => {
    const query = { matches, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    vi.stubGlobal("matchMedia", () => query);
    return query;
  };

  it.each([
    [true, "dark"],
    [false, "light"],
  ])("OS の設定がダークか: %s のときは %s を返す", (matches, expected) => {
    stub(matches);
    expect(colorScheme.getSnapshot()).toBe(expected);
  });

  it.each([
    ["light", true],
    ["dark", false],
  ])("data-theme が %s のときは、OS の設定より先に使う", (theme, osDark) => {
    stub(osDark);
    vi.stubGlobal("document", { documentElement: { dataset: { theme } } });
    expect(colorScheme.getSnapshot()).toBe(theme);
  });

  it("html の THEME_CHANGE を購読し、外すと購読を外す", () => {
    stub(false);
    const root = new EventTarget();
    vi.stubGlobal("document", { documentElement: root });
    const onChange = vi.fn();
    const unsubscribe = colorScheme.subscribe(onChange);
    root.dispatchEvent(new CustomEvent(THEME_CHANGE));
    unsubscribe();
    root.dispatchEvent(new CustomEvent(THEME_CHANGE));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("matchMedia が無いときは、light を返す", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(colorScheme.getSnapshot()).toBe("light");
  });

  it("OS の設定の変化を購読し、外すと購読を外す", () => {
    const query = stub(true);
    const onChange = () => undefined;
    colorScheme.subscribe(onChange)();
    expect([query.addEventListener.mock.calls, query.removeEventListener.mock.calls]).toStrictEqual(
      [[["change", onChange]], [["change", onChange]]],
    );
  });

  it("matchMedia が無いときも、購読と解除で投げない", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(() => colorScheme.subscribe(() => undefined)()).not.toThrow();
  });
});
