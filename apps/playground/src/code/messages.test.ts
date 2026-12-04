import type { ProcessInfo } from "@fukuemon/node-runtime";
import { describe, expect, it } from "vitest";

import {
  SUPPORTED_BROWSERS,
  bootFailureMessage,
  httpTabLabel,
  SAVE_HELP_LINES,
  saveStatusLabel,
  resetConfirmMessage,
  processLabel,
  projectName,
  shellName,
} from "./messages";

describe("projectName", () => {
  it("埋め込みの ID の 2 つ目の区切りを出し、ID が無いときは「サンプル」にする", () => {
    expect(projectName("intro/todo-app")).toBe("todo-app");
    expect(projectName(undefined)).toBe("サンプル");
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

const info = (
  name: string,
  status: ProcessInfo["status"] = { kind: "running" },
  kind: ProcessInfo["kind"] = "command",
): ProcessInfo => ({
  id: name,
  kind,
  name,
  status,
});

describe("bootFailureMessage", () => {
  it.each(["not-isolated", "timeout", "failed"] as const)(
    "%s のときも、対応するブラウザを添える",
    (reason) => {
      expect(bootFailureMessage(reason).endsWith(SUPPORTED_BROWSERS)).toBe(true);
    },
  );
});

describe("processLabel", () => {
  it.each([
    [
      "終了したプロセスは、終了コードを添える",
      info("npm install", { kind: "exited", code: 1 }),
      "npm install（終了 1）",
    ],
    ["動いているプロセスは、名前だけにする", info("サーバー"), "サーバー"],
  ])("%s", (_, process, expected) => {
    expect(processLabel(process)).toBe(expected);
  });
});

const shell = (name: string) => info(name, { kind: "running" }, "shell");

describe("shellName", () => {
  it.each([
    ["シェルが無いときは、番号を付けない", [info("npm install")], "シェル"],
    ["2 つ目のシェルは、2 を付ける", [shell("シェル"), info("サーバー")], "シェル 2"],
    ["名前で見分けず、シェルとして起動したプロセスを数える", [info("シェル")], "シェル"],
    ["3 つ目のシェルは、3 を付ける", [shell("シェル"), shell("シェル 2")], "シェル 3"],
  ])("%s", (_, processes, expected) => {
    expect(shellName(processes)).toBe(expected);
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
