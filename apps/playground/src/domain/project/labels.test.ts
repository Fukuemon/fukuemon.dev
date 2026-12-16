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
  const ok = { canSave: true, installing: false, overLimit: false, saveFailed: false };

  it.each([
    ["何も起きていない", ok, "保存しました"],
    ["npm install を待つ間", { ...ok, installing: true }, "読み込み中"],
    ["上限を超えた", { ...ok, overLimit: true }, "保存していません"],
    ["保存に失敗した", { ...ok, saveFailed: true }, "保存できません"],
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
