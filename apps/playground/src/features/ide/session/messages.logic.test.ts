import { describe, expect, it } from "vitest";

import {
  SAVE_HELP_LINES,
  SUPPORTED_BROWSERS,
  bootFailureMessage,
  commandFailedLine,
  httpTabLabel,
  resetConfirmMessage,
} from "./messages.logic";

describe("bootFailureMessage", () => {
  it.each(["not-isolated", "unsupported-engine", "timeout", "failed"] as const)(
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

describe("SAVE_HELP_LINES", () => {
  it("上限の数を、保存の上限からとる", () => {
    expect(SAVE_HELP_LINES[3]).toBe(
      "「保存していません」: ファイルが 1,000 個か 10 MB を超えたため、自動保存を停止しています。この後の変更はタブを閉じると消えます。別のタブで同じ教材が保存されたときも、保存を止めます。「選ぶ」から、残すほうを選べます。",
    );
  });
});

describe("resetConfirmMessage", () => {
  it.each([
    [false, "保存したファイルを消し、記事の初期状態に戻します。"],
    [true, "保存したファイル、DB、入力欄の SQL を消し、記事の初期状態に戻します。"],
  ])("DB を使うかが %s のときの本文", (database, message) => {
    expect(resetConfirmMessage(database)).toBe(message);
  });
});
