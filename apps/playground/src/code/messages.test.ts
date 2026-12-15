import { describe, expect, it } from "vitest";

import {
  SUPPORTED_BROWSERS,
  bootFailureMessage,
  httpTabLabel,
  SAVE_HELP_LINES,
  saveStatusLabel,
  resetConfirmMessage,
  commandFailedLine,
  projectName,
} from "./messages";
import { reactViteSample } from "../data/samples/samples";

describe("projectName", () => {
  it("記事のプロジェクトでは、埋め込みの ID の 2 つ目の区切りを出す", () => {
    expect(projectName({ embedId: "intro/todo-app" })).toBe("todo-app");
  });

  it("サンプルでは、サンプルの表示の名前を出す", () => {
    expect(projectName({ sample: reactViteSample })).toBe("React（Vite）");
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

describe("SAVE_HELP_LINES", () => {
  it("上限の数を、保存の上限からとる", () => {
    expect(SAVE_HELP_LINES[2]).toBe(
      "「保存していません」: ファイルが 1000 個か 10 MB を超えました。",
    );
  });
});

describe("resetConfirmMessage", () => {
  it.each([
    [false, "保存したファイルを消し、記事の初期の状態に戻します。"],
    [true, "保存したファイルと DB と、SQL の入力欄の SQL を消し、記事の初期の状態に戻します。"],
  ])("DB を使うかが %s のときの本文", (database, message) => {
    expect(resetConfirmMessage(database)).toBe(message);
  });
});

describe("bootFailureMessage", () => {
  it.each(["not-isolated", "timeout", "failed"] as const)(
    "%s のときも、対応するブラウザを添える",
    (reason) => {
      expect(bootFailureMessage(reason).endsWith(SUPPORTED_BROWSERS)).toBe(true);
    },
  );
});

describe("commandFailedLine", () => {
  it("コマンドと終了コードを入れる", () => {
    expect(commandFailedLine("npm install", 1)).toBe("npm install が終了コード 1 で終わりました。");
  });
});

describe("httpTabLabel", () => {
  it.each([
    ["記録が無いときは、件数を添えない", 0, "ネットワーク"],
    ["記録があるときは、件数を添える", 8, "ネットワーク（8）"],
  ])("%s", (_, count, expected) => {
    expect(httpTabLabel(count)).toBe(expected);
  });
});
