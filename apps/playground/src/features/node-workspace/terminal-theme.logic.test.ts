import { toVsCodeTheme } from "@fukuemon/ui";
import { describe, expect, it } from "vitest";

import { toXtermTheme } from "./terminal-theme.logic";

describe("toXtermTheme", () => {
  it("端末の背景、文字、カーソル、ANSI の 16 色を、VS Code の形式のテーマから写す", () => {
    const { colors } = toVsCodeTheme("light");
    const ansi = ["Black", "Red", "Green", "Yellow", "Blue", "Magenta", "Cyan", "White"];
    expect(toXtermTheme(toVsCodeTheme("light"))).toStrictEqual({
      background: colors["terminal.background"],
      foreground: colors["terminal.foreground"],
      cursor: colors["terminal.foreground"],
      ...Object.fromEntries(
        ansi.flatMap((name) => [
          [name.toLowerCase(), colors[`terminal.ansi${name}`]],
          [`bright${name}`, colors[`terminal.ansiBright${name}`]],
        ]),
      ),
    });
  });
});

describe("toXtermTheme の background", () => {
  it("background を渡すと、端末の背景をその色にし、ほかの色は変えない", () => {
    const base = toXtermTheme(toVsCodeTheme("dark"));
    const other = toVsCodeTheme("light").colors["terminal.background"];
    expect(toXtermTheme(toVsCodeTheme("dark"), other)).toStrictEqual({
      ...base,
      background: other,
    });
  });
});
