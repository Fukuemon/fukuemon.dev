import { describe, expect, it } from "vitest";
import type { Season, TimeOfDay } from "../../domain/season";
import { sealLabel, sealText } from "./colophon.logic";

describe("sealText と sealLabel", () => {
  it.each<[Season, TimeOfDay, string, string]>([
    ["spring", "morning", "春朝", "春の朝"],
    ["spring", "day", "春昼", "春の昼"],
    ["spring", "evening", "春夕", "春の夕方"],
    ["spring", "night", "春夜", "春の夜"],
    ["summer", "morning", "夏朝", "夏の朝"],
    ["summer", "day", "夏昼", "夏の昼"],
    ["summer", "evening", "夏夕", "夏の夕方"],
    ["summer", "night", "夏夜", "夏の夜"],
    ["autumn", "morning", "秋朝", "秋の朝"],
    ["autumn", "day", "秋昼", "秋の昼"],
    ["autumn", "evening", "秋夕", "秋の夕方"],
    ["autumn", "night", "秋夜", "秋の夜"],
    ["winter", "morning", "冬朝", "冬の朝"],
    ["winter", "day", "冬昼", "冬の昼"],
    ["winter", "evening", "冬夕", "冬の夕方"],
    ["winter", "night", "冬夜", "冬の夜"],
  ])("%s と %s は、印の %s と読み上げの %s を返す", (season, time, text, label) => {
    expect({ text: sealText(season, time), label: sealLabel(season, time) }).toStrictEqual({
      text,
      label,
    });
  });
});
