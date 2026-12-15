import { describe, expect, it } from "vitest";

import {
  SUPPORTED_BROWSERS,
  bootFailureMessage,
  commandFailedLine,
  httpTabLabel,
} from "./messages";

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
