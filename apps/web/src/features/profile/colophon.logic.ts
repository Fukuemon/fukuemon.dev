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

const SEASON_LABEL: Readonly<Record<Season, string>> = {
  spring: "春",
  summer: "夏",
  autumn: "秋",
  winter: "冬",
};

const TIME_LABEL: Readonly<Record<TimeOfDay, string>> = {
  morning: "朝",
  day: "昼",
  evening: "夕方",
  night: "夜",
};

/** JavaScript が無効で季節と時間帯が決まらないときに表示する、巻末の既定の終わりの文 */
export const DEFAULT_COLOPHON_MESSAGE =
  "最後までご覧いただきました。記事やプレイグラウンドもあわせてご覧ください。";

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
 * 巻末の印と同じ季節と時間帯の内容を、読み上げでも分かる隣の文として返す。
 *
 * @param season - 季節
 * @param time - 時間帯
 * @returns 季節と時間帯を含む巻末の終わりの文
 * @example
 * colophonMessage("winter", "night") // => "冬の夜の庭をご覧いただきました。記事やプレイグラウンドもあわせてご覧ください。"
 */
export function colophonMessage(season: Season, time: TimeOfDay): string {
  return `${SEASON_LABEL[season]}の${TIME_LABEL[time]}の庭をご覧いただきました。記事やプレイグラウンドもあわせてご覧ください。`;
}
