import { describe, expect, it } from "vitest";
import { numberActivities } from "./activities.logic";

describe("numberActivities", () => {
  it("href がある肩書きにだけ、0 から並びの順に番号を付ける", () => {
    const roles = [{ text: "a", href: "/a" }, { text: "b" }, { text: "c", href: "/c" }];
    expect(numberActivities(roles).map((r) => r.activityIndex)).toStrictEqual([0, undefined, 1]);
  });

  it("肩書きの文と href はそのまま残す", () => {
    expect(numberActivities([{ text: "a", href: "/a" }])).toStrictEqual([
      { text: "a", href: "/a", activityIndex: 0 },
    ]);
  });
});
