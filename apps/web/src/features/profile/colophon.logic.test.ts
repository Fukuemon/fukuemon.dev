import { describe, expect, it } from "vitest";
import type { Season, TimeOfDay } from "../../domain/season";
import { DEFAULT_COLOPHON_MESSAGE, colophonMessage, sealText } from "./colophon.logic";

describe("sealText", () => {
  it.each<[Season, TimeOfDay, string]>([
    ["spring", "morning", "春朝"],
    ["spring", "day", "春昼"],
    ["spring", "evening", "春夕"],
    ["spring", "night", "春夜"],
    ["summer", "morning", "夏朝"],
    ["summer", "day", "夏昼"],
    ["summer", "evening", "夏夕"],
    ["summer", "night", "夏夜"],
    ["autumn", "morning", "秋朝"],
    ["autumn", "day", "秋昼"],
    ["autumn", "evening", "秋夕"],
    ["autumn", "night", "秋夜"],
    ["winter", "morning", "冬朝"],
    ["winter", "day", "冬昼"],
    ["winter", "evening", "冬夕"],
    ["winter", "night", "冬夜"],
  ])("%s と %s は %s の 2 文字を返す", (season, time, expected) => {
    expect(sealText(season, time)).toBe(expected);
  });
});

describe("colophonMessage", () => {
  it.each<[Season, TimeOfDay, string]>([
    [
      "spring",
      "morning",
      "春の朝にお越しいただき、ありがとうございます。記事やプレイグラウンドもあわせてご覧ください。",
    ],
    [
      "summer",
      "day",
      "夏の昼にお越しいただき、ありがとうございます。記事やプレイグラウンドもあわせてご覧ください。",
    ],
    [
      "autumn",
      "evening",
      "秋の夕方にお越しいただき、ありがとうございます。記事やプレイグラウンドもあわせてご覧ください。",
    ],
    [
      "winter",
      "night",
      "冬の夜にお越しいただき、ありがとうございます。記事やプレイグラウンドもあわせてご覧ください。",
    ],
  ])("%s と %s は、季節と時間帯の内容を含む隣の文を返す", (season, time, expected) => {
    expect(colophonMessage(season, time)).toBe(expected);
  });

  it("既定の終わりの文が空でない", () => {
    expect(DEFAULT_COLOPHON_MESSAGE.length).toBeGreaterThan(0);
  });
});
