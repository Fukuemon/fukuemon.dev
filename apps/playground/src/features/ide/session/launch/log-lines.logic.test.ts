import { describe, expect, it } from "vitest";

import { type LogBuffer, MAX_LOG_LINES, appendLog, emptyLog } from "./log-lines.logic";

const output = (...chunks: string[]) =>
  chunks.reduce<LogBuffer>(
    (buffer, text, index) => appendLog(buffer, { kind: "output", text }, index),
    emptyLog,
  );

const texts = (buffer: LogBuffer) =>
  buffer.lines.map((line) => line.spans.map((span) => span.text).join(""));

describe("appendLog", () => {
  it("改行で行を分け、行の途中の出力は次の出力で続ける。時刻は行を出し始めた時刻である", () => {
    const buffer = output("ab", "c\r\n\r\nd\n");
    expect({ texts: texts(buffer), times: buffer.lines.map((line) => line.time) }).toStrictEqual({
      texts: ["abc", "", "d"],
      times: [0, 1, 1],
    });
  });

  it.each([
    ["CR", ["10%\r", "50%\r100%\n"]],
    ["行の先頭への移動と行の消去", ["10%\u001B[1G\u001B[0K", "100%\n"]],
    ["行の全部の消去", ["10%\u001B[2K\u001B[1G100%\n"]],
  ])("%s の後の文字は、同じ行を書き直す", (_, chunks) => {
    expect(texts(output(...chunks))).toStrictEqual(["100%"]);
  });

  it("色と太字は、解除の制御が出るまで次の行にも続ける", () => {
    const buffer = output("\u001B[1;32mok\nstill\u001B[0m plain");
    expect(buffer.lines.map((line) => line.spans)).toStrictEqual([
      [{ bold: true, color: 2, text: "ok" }],
      [{ bold: true, color: 2, text: "still" }, { text: " plain" }],
    ]);
  });

  it("256 色と RGB の色の引数は、ほかの属性として読まない", () => {
    expect(output("\u001B[38;5;1ma\u001B[38;2;1;1;1mb").lines[0]?.spans).toStrictEqual([
      { text: "ab" },
    ]);
  });

  it("出力の切れ目で分かれた制御の列を、文字として出さない", () => {
    expect(output("a\u001B[3", "1mb", "\u001B]0;title", "\u0007c").lines[0]?.spans).toStrictEqual([
      { text: "a" },
      { color: 1, text: "bc" },
    ]);
  });

  it("コマンドの行と失敗の行は、前の行を閉じて 1 行で足す", () => {
    const buffer = appendLog(output("half"), { kind: "error", text: "failed" }, 1);
    const next = appendLog(buffer, { kind: "output", text: "after" }, 2);
    expect(texts(next)).toStrictEqual(["half", "failed", "after"]);
  });

  it(`行は新しいほうから ${MAX_LOG_LINES} 行だけ残す`, () => {
    const all = Array.from({ length: MAX_LOG_LINES + 2 }, (_, index) => `${index}\n`).join("");
    const kept = texts(output(all));
    expect([kept.length, kept[0]]).toStrictEqual([MAX_LOG_LINES, "2"]);
  });
});
