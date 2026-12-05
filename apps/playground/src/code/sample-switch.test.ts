import { describe, expect, it } from "vitest";

import { needsSwitchConfirm } from "./sample-switch";

describe("needsSwitchConfirm", () => {
  it.each([
    [{ overLimit: true, saveFailed: false }, true],
    [{ overLimit: false, saveFailed: true }, true],
    [{ overLimit: true, saveFailed: true }, true],
    [{ overLimit: false, saveFailed: false }, false],
  ])("%o では %s を返す", (state, expected) => {
    expect(needsSwitchConfirm(state)).toBe(expected);
  });
});
