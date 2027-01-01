import { describe, expect, it } from "vitest";

import { sqlOnlyNoticeKinds } from "./notice-kinds.logic";

const base = { canSave: true, saveFailed: false, resetFailure: undefined };

describe("sqlOnlyNoticeKinds", () => {
  it("何も起きていないときは、知らせを出さない", () => {
    expect(sqlOnlyNoticeKinds(base)).toStrictEqual([]);
  });

  it("保存に失敗したときは、保存の失敗を出す", () => {
    expect(sqlOnlyNoticeKinds({ ...base, saveFailed: true })).toStrictEqual(["save-failed"]);
  });

  it("保存できないときは、保存の失敗の印によらず、保存できない状態だけを出す", () => {
    expect(sqlOnlyNoticeKinds({ ...base, canSave: false, saveFailed: true })).toStrictEqual([
      "cannot-save",
    ]);
  });

  it("保存の知らせとリセットの失敗を、この順に並べる", () => {
    expect(sqlOnlyNoticeKinds({ ...base, saveFailed: true, resetFailure: "other" })).toStrictEqual([
      "save-failed",
      "reset-failed",
    ]);
  });

  it("別のタブが理由のリセットの失敗は、ほかの失敗と分ける", () => {
    expect(sqlOnlyNoticeKinds({ ...base, resetFailure: "in-use" })).toStrictEqual(["reset-in-use"]);
  });
});
