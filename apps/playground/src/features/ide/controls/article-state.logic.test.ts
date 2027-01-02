import { describe, expect, it } from "vitest";

import { nodeArticleState } from "./article-state.logic";

const base = {
  pane: "editor" as const,
  startup: { kind: "started" },
  bootFailed: false,
  booted: true,
  busy: false,
  running: false,
  canRun: true,
  canSave: true,
  overLimit: false,
  saveFailed: false,
  conflicted: false,
  savePending: false,
};

const state = (overrides: Partial<Parameters<typeof nodeArticleState>[0]>) =>
  nodeArticleState({ ...base, ...overrides });

describe("Node の教材の知らせ", () => {
  it.each([
    ["起動できなかった", { bootFailed: true }, "failed"],
    ["起動できた", {}, "ready"],
    ["起動を始めていない", { booted: false, startup: { kind: "idle" } }, "idle"],
    ["起動を待っている", { booted: false, startup: { kind: "installing" } }, "booting"],
  ])("%sときの boot", (_, overrides, boot) => {
    expect(state(overrides).boot).toBe(boot);
  });

  it.each([
    ["押せる", {}, true],
    ["画面が押せない", { canRun: false }, false],
    ["ほかの操作の途中", { busy: true }, false],
    ["実行中", { running: true }, true],
  ])("「実行」が%sときの canRun", (_, overrides, canRun) => {
    expect(state(overrides).canRun).toBe(canRun);
  });

  it.each([
    ["保存できない", { canSave: false, overLimit: true }, "unavailable"],
    ["上限を超えた", { overLimit: true, saveFailed: true }, "over-limit"],
    ["別のタブの保存で保存を止めた", { conflicted: true, savePending: true }, "over-limit"],
    ["別のタブの保存で止め、失敗もした", { conflicted: true, saveFailed: true }, "over-limit"],
    ["保存に失敗した", { saveFailed: true, savePending: true }, "failed"],
    ["保存を待っている", { savePending: true }, "unsaved"],
    ["保存した", {}, "saved"],
  ])("%sときの save", (_, overrides, save) => {
    expect(state(overrides).save).toBe(save);
  });
});
