import { describe, expect, it } from "vitest";
import { isSeason, isTimeOfDay, seasonOf, timeOfDayOf } from "./season";
import { rebuild } from "../shared/lib/rebuild.logic";

const dateOn = (m: number, d: number) => new Date(2026, m - 1, d, 12);
const dateAt = (h: number, min: number) => new Date(2026, 10, 13, h, min);

describe("seasonOf", () => {
  it.each([
    [2, 28, "winter"],
    [3, 1, "spring"],
    [5, 31, "spring"],
    [6, 1, "summer"],
    [8, 31, "summer"],
    [9, 1, "autumn"],
    [11, 30, "autumn"],
    [12, 1, "winter"],
    [1, 1, "winter"],
  ] as const)("%i 月 %i 日は %s", (m, d, season) => {
    expect(seasonOf(dateOn(m, d))).toBe(season);
  });
});

describe("timeOfDayOf", () => {
  it.each([
    [0, 0, "night"],
    [4, 59, "night"],
    [5, 0, "morning"],
    [9, 59, "morning"],
    [10, 0, "day"],
    [15, 59, "day"],
    [16, 0, "evening"],
    [18, 59, "evening"],
    [19, 0, "night"],
    [23, 59, "night"],
  ] as const)("%i 時 %i 分は %s", (h, min, time) => {
    expect(timeOfDayOf(dateAt(h, min))).toBe(time);
  });
});

describe("isSeason と isTimeOfDay", () => {
  it.each(["auto", "", undefined])("%s は、季節でも時間帯でもない", (value) => {
    expect([isSeason(value), isTimeOfDay(value)]).toStrictEqual([false, false]);
  });

  it("季節と時間帯の値を、それぞれ見分ける", () => {
    expect([isSeason("winter"), isTimeOfDay("evening")]).toStrictEqual([true, true]);
  });
});

describe("inline script に埋め込む形", () => {
  it("2 つの関数は、文字列から作り直しても、外の名前を参照せずに動く", () => {
    const season = rebuild(seasonOf);
    const time = rebuild(timeOfDayOf);
    const d = new Date(2026, 10, 13, 20);
    expect([season(d), time(d)]).toStrictEqual(["autumn", "night"]);
  });
});
