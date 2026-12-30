import { describe, expect, it } from "vitest";
import { numberActivities } from "./activities.logic";

describe("numberActivities", () => {
  it("href がある肩書きにだけ、0 から並びの順に番号を付ける", () => {
    const roles = [
      { text: "a", title: "x", href: "/a" },
      { text: "b", title: "y" },
      { text: "c", title: "z", href: "/c" },
    ];
    expect(numberActivities(roles).map((r) => r.activityIndex)).toStrictEqual([0, undefined, 1]);
  });

  it("団体の名前、肩書き、href はそのまま残す", () => {
    expect(numberActivities([{ text: "a", title: "x", href: "/a" }])).toStrictEqual([
      { text: "a", title: "x", href: "/a", activityIndex: 0 },
    ]);
  });
});
