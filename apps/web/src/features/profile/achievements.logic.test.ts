import { describe, expect, it } from "vitest";
import { splitAchievements, talks, writings, type Achievement } from "./achievements.logic";

const sample = (count: number): Achievement[] =>
  Array.from({ length: count }, (_, index) => ({
    date: "2025/01/01",
    kind: "登壇",
    title: `題 ${index}`,
  }));

describe("splitAchievements", () => {
  it.each([
    [0, 0, 0],
    [4, 4, 0],
    [5, 4, 1],
    [12, 4, 8],
  ])("%i 件は、%i 件を出し、%i 件をたたむ", (count, shown, folded) => {
    const result = splitAchievements(sample(count));
    expect([result.shown.length, result.folded.length]).toStrictEqual([shown, folded]);
  });

  it("先頭の 4 件を出し、番号は一覧の通しで付く", () => {
    const result = splitAchievements(sample(6));
    expect(result.shown.map(({ title, index }) => [title, index])).toStrictEqual([
      ["題 0", 0],
      ["題 1", 1],
      ["題 2", 2],
      ["題 3", 3],
    ]);
    expect(result.folded.map(({ title, index }) => [title, index])).toStrictEqual([
      ["題 4", 4],
      ["題 5", 5],
    ]);
  });
});

describe("登壇と運営、執筆のデータ", () => {
  it.each([
    ["登壇と運営", talks, ["2025/12/13", "2025/07/25"]],
    ["執筆", writings, ["2026/12/23", "2025/12/25", "2024/12/01", "2024/09/30"]],
  ] as const)("%s は新しい順に並ぶ", (_name, items, expected) => {
    const dates = items.map((item) => item.date);
    expect(dates).toStrictEqual(expected);
    expect(dates).toStrictEqual([...dates].sort().reverse());
  });
});
