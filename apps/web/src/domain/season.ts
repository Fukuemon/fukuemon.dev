// 2 つの関数は、`head` の inline script に文字列にして埋め込む。
// 文字列にして運ぶので、関数の外の名前を参照しない。
// 場面と island は関数を呼び直さず、`html` の `data-season` と `data-time` を読む。

/** 季節。表示の設定（`shared/site-settings/settings.ts`）の選べる値から `auto` を除いたものと一致させる（`features/garden-stage/stage.adapter.test.ts` が型で確かめる） */
export type Season = "spring" | "summer" | "autumn" | "winter";
/** 時間帯。表示の設定の選べる値から `auto` を除いたものと一致させる */
export type TimeOfDay = "morning" | "day" | "evening" | "night";

/** 値が季節の 1 つかを調べる。`html` の `data-season` のような、外から来る値に使う。 */
export function isSeason(value: unknown): value is Season {
  return value === "spring" || value === "summer" || value === "autumn" || value === "winter";
}

/** 値が時間帯の 1 つかを調べる。`html` の `data-time` のような、外から来る値に使う。 */
export function isTimeOfDay(value: unknown): value is TimeOfDay {
  return value === "morning" || value === "day" || value === "evening" || value === "night";
}

/** 場面の季節と時間帯 */
export interface SeasonTime {
  readonly season: Season;
  readonly time: TimeOfDay;
}

/** 端末の日付の月で季節を返す。3〜5 月が春、6〜8 月が夏、9〜11 月が秋、12〜2 月が冬である。 */
export function seasonOf(date: Date): Season {
  const seasons: readonly Season[] = ["winter", "spring", "summer", "autumn"];
  return seasons[Math.floor(((date.getMonth() + 1) % 12) / 3)] ?? "winter";
}

/** 端末の時刻で時間帯を返す。境目の時刻は、後ろの時間帯に入る。 */
export function timeOfDayOf(date: Date): TimeOfDay {
  const h = date.getHours();
  if (h < 5) return "night";
  if (h < 10) return "morning";
  if (h < 16) return "day";
  if (h < 19) return "evening";
  return "night";
}
