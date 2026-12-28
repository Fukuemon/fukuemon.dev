import { describe, expect, it } from "vitest";

import { SCROLL_TEXT_COLORS } from "./ink/scene-colors.logic";
import { applyScrollColors } from "./scroll-colors.adapter";

describe("applyScrollColors", () => {
  it.each(["morning", "day", "evening", "night"] as const)(
    "%s の場合、文字と余白の色を CSS の変数に入れること",
    (time) => {
      const set = new Map<string, string | null>();

      applyScrollColors({ setProperty: (name, value) => set.set(name, value) }, time);

      expect(Object.fromEntries(set)).toEqual({
        "--scroll-text": SCROLL_TEXT_COLORS[time].text,
        "--scroll-sub": SCROLL_TEXT_COLORS[time].sub,
        "--scroll-margin-color": SCROLL_TEXT_COLORS[time].margin,
      });
    },
  );
});
