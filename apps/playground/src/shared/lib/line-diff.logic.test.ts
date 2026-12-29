import { describe, expect, it } from "vitest";

import { diffLines, diffRows, sameLines } from "./line-diff.logic";

const summary = (base: string | undefined, current: string) => {
  const diff = diffLines(base, current);
  return {
    marks: Object.fromEntries(diff.marks),
    removed: diff.removed.map(({ before, text, paired }) => ({ before, text, paired })),
    counts: diff.counts,
  };
};

const NONE = { marks: {}, removed: [], counts: { add: 0, change: 0, removed: 0 } };

describe("diffLines", () => {
  it("足した行に追加の印を付ける", () => {
    expect(summary("a\nc", "a\nb\nc")).toEqual({
      ...NONE,
      marks: { 2: "add" },
      counts: { add: 1, change: 0, removed: 0 },
    });
  });

  it("似た行への書き換えを変更にし、元の行を消えた行に残す", () => {
    expect(summary("const port = 3000;\nlisten();", "const port = 4000;\nlisten();")).toEqual({
      marks: { 1: "change" },
      removed: [{ before: 1, text: "const port = 3000;", paired: true }],
      counts: { add: 0, change: 1, removed: 0 },
    });
  });

  it("似ていない行への置き換えは、追加と削除にする", () => {
    expect(summary("a\nfoo\nc", "a\nxyz\nc")).toEqual({
      marks: { 2: "add" },
      removed: [{ before: 2, text: "foo", paired: false }],
      counts: { add: 1, change: 0, removed: 1 },
    });
  });

  it("消えた行は、次に残る行の前に置く", () => {
    expect(summary("a\nb\nc\nd", "a\nd")).toEqual({
      ...NONE,
      removed: [
        { before: 2, text: "b", paired: false },
        { before: 2, text: "c", paired: false },
      ],
      counts: { add: 0, change: 0, removed: 2 },
    });
  });

  it("末尾の行を消したときは、行数より 1 大きい位置に置く", () => {
    expect(summary("a\nb", "a").removed).toEqual([{ before: 2, text: "b", paired: false }]);
  });

  it("元のコードに戻すと、差分が無くなる", () => {
    expect(summary("a\nb\n", "a\nb\n")).toEqual(NONE);
  });

  it("空のファイルに書き足すと、追加だけになる", () => {
    expect(summary("", "a")).toEqual({
      ...NONE,
      marks: { 1: "add" },
      counts: { add: 1, change: 0, removed: 0 },
    });
  });

  it("全部の行を消すと、削除だけになる", () => {
    expect(summary("a", "")).toEqual({
      ...NONE,
      removed: [{ before: 1, text: "a", paired: false }],
      counts: { add: 0, change: 0, removed: 1 },
    });
  });

  it("最後の改行を足すと、空の行の追加になる", () => {
    expect(summary("a", "a\n").marks).toEqual({ 2: "add" });
  });

  it("最後の改行を消すと、空の行の削除になる", () => {
    expect(summary("a\n", "a").removed).toEqual([{ before: 2, text: "", paired: false }]);
  });

  it("元のコードに無いファイルは、全部の行を追加にする", () => {
    const diff = diffLines(undefined, "a\nb");
    expect(diff.isNew).toBe(true);
    expect([...diff.marks]).toEqual([
      [1, "add"],
      [2, "add"],
    ]);
  });

  it("改行の文字の違いだけでは、差分にしない", () => {
    expect(summary("a\r\nb", "a\nb")).toEqual(NONE);
  });

  it("消えた行を、続く今の行の前に並べる", () => {
    const current = "a\nconst port = 4000;";
    expect(diffRows(diffLines("a\nconst port = 3000;\nb", current), current)).toEqual([
      { kind: "remove", text: "const port = 3000;", paired: true },
      { kind: "remove", text: "b", paired: false },
      { kind: "change", line: 2, text: "const port = 4000;" },
    ]);
  });
});

describe("sameLines", () => {
  it("行の区切りの違いだけなら同じとし、末尾の改行の有無は違いとする", () => {
    expect([sameLines("a\nb", "a\r\nb"), sameLines("a", "a\n"), sameLines("", "")]).toEqual([
      true,
      false,
      true,
    ]);
  });
});
