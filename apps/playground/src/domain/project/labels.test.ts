import { describe, expect, it } from "vitest";

import { projectName, saveStatusLabel } from "./labels";

describe("projectName", () => {
  it("記事のプロジェクトでは、埋め込みの ID の 2 つ目の区切りを出す", () => {
    expect(projectName({ embedId: "intro/todo-app" })).toBe("todo-app");
  });

  it("サンプルでは、サンプルの表示の名前を出す", () => {
    expect(projectName({ sample: { name: "React（Vite）" } })).toBe("React（Vite）");
  });
});

describe("saveStatusLabel", () => {
  const ok = {
    canSave: true,
    installing: false,
    overLimit: false,
    saveFailed: false,
    pending: false,
    savedAt: undefined,
    compact: false,
  };

  it.each([
    ["何も起きていない", ok, "保存済み"],
    ["保存を待っている", { ...ok, pending: true }, "未保存"],
    [
      "このページで保存した",
      { ...ok, savedAt: new Date(2026, 0, 1, 14, 5).getTime() },
      "保存済み 14:05",
    ],
    ["幅が狭い", { ...ok, savedAt: 0, compact: true }, "保存済み"],
    ["npm install を待つ間", { ...ok, installing: true }, "読み込み中"],
    ["上限を超えた", { ...ok, overLimit: true }, "保存していません"],
    ["保存に失敗した", { ...ok, saveFailed: true }, "保存できませんでした"],
    ["IndexedDB を使えない", { ...ok, canSave: false }, "保存できません"],
    [
      "IndexedDB を使えず npm install を待つ間",
      { ...ok, canSave: false, installing: true },
      "保存できません",
    ],
    [
      "上限を超えて npm install を待つ間",
      { ...ok, installing: true, overLimit: true },
      "読み込み中",
    ],
    ["上限を超えて失敗も残る", { ...ok, overLimit: true, saveFailed: true }, "保存していません"],
  ])("%s ときのラベル", (_, state, label) => {
    expect(saveStatusLabel(state)).toBe(label);
  });
});
