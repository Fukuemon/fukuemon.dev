import { describe, expect, it } from "vitest";

import {
  type StateBadgeItem,
  badgeItemKey,
  estimateBadgesWidth,
  shouldCollapseForAvailableWidth,
  summaryBadgeLabel,
  summaryBadgeTone,
} from "./StateBadgeGroup";

const item = (tone: StateBadgeItem["tone"], name: string): StateBadgeItem => ({
  name,
  tone,
  label: name,
  title: name,
  children: name,
});

describe("StateBadgeGroup のまとめ判定", () => {
  it("最も重い tone を選び、ラベルは失敗・注意・知らせで分ける", () => {
    const withDanger = [item("info", "a"), item("warning", "b"), item("danger", "c")];
    const dangerTone = summaryBadgeTone(withDanger);
    expect([dangerTone, summaryBadgeLabel(dangerTone, withDanger.length)]).toStrictEqual([
      "danger",
      "失敗など 3 件",
    ]);

    const warningAndInfo = [item("info", "a"), item("warning", "b")];
    const warningTone = summaryBadgeTone(warningAndInfo);
    expect([warningTone, summaryBadgeLabel(warningTone, warningAndInfo.length)]).toStrictEqual([
      "warning",
      "注意 2 件",
    ]);

    const infoOnly = [item("info", "a"), item("success", "b")];
    const infoTone = summaryBadgeTone(infoOnly);
    expect([infoTone, summaryBadgeLabel(infoTone, infoOnly.length)]).toStrictEqual([
      "info",
      "知らせ 2 件",
    ]);
  });

  it("空き幅が 0 のときは折りたたみ、undefined のときは展開する", () => {
    expect(shouldCollapseForAvailableWidth(120, 0)).toBe(true);
    expect(shouldCollapseForAvailableWidth(120, undefined)).toBe(false);
    expect(shouldCollapseForAvailableWidth(120, 119)).toBe(true);
    expect(shouldCollapseForAvailableWidth(120, 120)).toBe(false);
  });

  it("バッジごとの幅を name と label で控え、全て既知のときだけ合計幅を見積もる", () => {
    const a = badgeItemKey(item("danger", "a"));
    const b = badgeItemKey(item("warning", "b"));
    const c = badgeItemKey(item("info", "c"));
    const widths = new Map([
      [a, 60],
      [b, 70],
    ]);
    expect(estimateBadgesWidth([], widths, 8)).toBe(0);
    expect(estimateBadgesWidth([a, b], widths, 8)).toBe(138);
    expect(estimateBadgesWidth([a, b, c], widths, 8)).toBeUndefined();
  });
});
