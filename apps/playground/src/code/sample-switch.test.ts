import { describe, expect, it } from "vitest";

import { needsSwitchConfirm } from "./sample-switch";

describe("needsSwitchConfirm", () => {
  it.each([
    [{ overLimit: true, saveFailed: false, savePending: false }, true],
    [{ overLimit: false, saveFailed: true, savePending: false }, true],
    [{ overLimit: false, saveFailed: false, savePending: true }, true],
    [{ overLimit: false, saveFailed: false, savePending: false, databaseWritten: true }, true],
    [{ overLimit: false, saveFailed: false, savePending: false, running: true }, true],
    [{ overLimit: false, saveFailed: false, savePending: false, inTransaction: true }, true],
    [{ overLimit: true, saveFailed: true, savePending: true }, true],
    [{ overLimit: false, saveFailed: false, savePending: false }, false],
    [
      {
        overLimit: false,
        saveFailed: false,
        savePending: false,
        databaseWritten: false,
        running: false,
        inTransaction: false,
      },
      false,
    ],
  ])("%o では %s を返す", (state, expected) => {
    expect(needsSwitchConfirm(state)).toBe(expected);
  });
});
