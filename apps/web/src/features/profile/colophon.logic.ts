import type { Season, TimeOfDay } from "../../domain/season";

const SEASON_KANJI: Readonly<Record<Season, string>> = {
  spring: "春",
  summer: "夏",
  autumn: "秋",
  winter: "冬",
};

const TIME_KANJI: Readonly<Record<TimeOfDay, string>> = {
  morning: "朝",
  day: "昼",
  evening: "夕",
  night: "夜",
};

const TIME_LABEL: Readonly<Record<TimeOfDay, string>> = {
  morning: "朝",
  day: "昼",
  evening: "夕方",
  night: "夜",
};

/**
 * 季節と時間帯から、巻末に押す 2 文字の印の文字を返す。
 *
 * @param season - 季節
 * @param time - 時間帯
 * @returns 季節 1 文字と時間帯 1 文字を並べた 2 文字の印
 * @example
 * sealText("winter", "night") // => "冬夜"
 */
export function sealText(season: Season, time: TimeOfDay): string {
  return `${SEASON_KANJI[season]}${TIME_KANJI[time]}`;
}

/**
 * 季節と時間帯から、巻末の印を読み上げるときの言葉を返す。
 *
 * @param season - 季節
 * @param time - 時間帯
 * @returns 「{季節}の{時間帯}」の形の言葉
 * @example
 * sealLabel("winter", "night") // => "冬の夜"
 */
export function sealLabel(season: Season, time: TimeOfDay): string {
  return `${SEASON_KANJI[season]}の${TIME_LABEL[time]}`;
}
