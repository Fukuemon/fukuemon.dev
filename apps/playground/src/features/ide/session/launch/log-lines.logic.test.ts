import { describe, expect, it } from "vitest";

import {
  type LogBuffer,
  MAX_LINE_LENGTH,
  MAX_LOG_LINES,
  appendLog,
  dropStream,
  emptyLog,
} from "./log-lines.logic";

const output = (...chunks: string[]) =>
  chunks.reduce<LogBuffer>(
    (buffer, text, index) => appendLog(buffer, { kind: "output", text, source: 0 }, index),
    emptyLog,
  );

/** source と出力の組を順に足す。 */
const interleaved = (...chunks: [number, string][]) =>
  chunks.reduce<LogBuffer>(
    (buffer, [source, text], index) => appendLog(buffer, { kind: "output", text, source }, index),
    emptyLog,
  );

const texts = (buffer: LogBuffer) =>
  buffer.lines.map((line) => line.spans.map((span) => span.text).join(""));

const hexColor = (...channels: number[]) =>
  `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;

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

  it.each([
    ["背景色", "\u001B[41;103ma", { background: 11 }],
    ["背景色の解除", "\u001B[41m\u001B[49ma", {}],
    ["256 色", "\u001B[38;5;196;48;5;232ma", { color: 196, background: 232 }],
    ["RGB の色", "\u001B[38;2;1;2;255ma", { color: hexColor(1, 2, 255) }],
    [": の区切りの RGB の色", "\u001B[48:2::16:32:48ma", { background: hexColor(16, 32, 48) }],
    [": の区切りの 256 色", "\u001B[38:5:9ma", { color: 9 }],
    [": の下位の値", "\u001B[4:3ma", {}],
    ["下線の色の引数", "\u001B[58;5;1ma", {}],
    ["数字と区切りでない引数の m", "\u001B[>4;1ma", {}],
  ])("%s を読む", (_, text, style) => {
    expect(output(text).lines[0]?.spans).toStrictEqual([{ ...style, text: "a" }]);
  });

  it("出力の切れ目で分かれた制御の列を、文字として出さない", () => {
    expect(output("a\u001B[3", "1mb", "\u001B]0;title", "\u0007c").lines[0]?.spans).toStrictEqual([
      { text: "a" },
      { color: 1, text: "bc" },
    ]);
  });

  it.each([
    ["中間の文字を持つ列", ["a\u001B(Bb"]],
    ["DCS", ["a\u001BP1$r0m\u001B\\b"]],
    ["APC、PM、SOS", ["a\u001B_x\u001B\\\u001B^y\u001B\\\u001BXz\u001B\\b"]],
    ["CAN と SUB で打ち切った列", ["a\u001B_x\u0018\u001B]y\u001Ab"]],
    [
      "U+009C で終えた短い列",
      ["a\u001B]0;title\u009C\u001BPq\u009C\u001B_x\u009C\u001B^y\u009C\u001BXz\u009Cb"],
    ],
    ["U+009C で打ち切った CSI と中間の文字の列", ["a\u001B[3\u009C\u001B(\u009Cb"]],
    ["U+009C の直前で分かれた列", ["a\u001B]0;title", "\u009Cb"]],
    ["U+009C の直後で分かれた列", ["a\u001B]0;title\u009C", "b"]],
    ["U+009C で終えた上限を超えた列", [`a\u001B]0;${"t".repeat(5000)}`, "more\u009Cb"]],
    ["分かれて届いた OSC の後の別の ESC", ["a\u001B]0;hello\u001B[", "mb"]],
    ["分かれて届いた APC の後の別の ESC", ["a\u001B_hello\u001B[", "mb"]],
    ["別の ESC で打ち切った列", ["a\u001B_hello\u001B[mb"]],
    ["中間の文字の後で分かれた列", ["a\u001B(", "Bb"]],
    ["ST の途中で分かれた列", ["a\u001BPabc\u001B", "\\b"]],
    ["上限を超えた OSC", [`a\u001B]0;${"t".repeat(5000)}`, "more\u0007b"]],
    ["上限を超えた DCS", [`a\u001BP${"t".repeat(5000)}\u001B`, "\\b"]],
  ])("%s は、中身を出さない", (_, chunks) => {
    expect(texts(output(...chunks))).toStrictEqual(["ab"]);
  });

  it.each([
    ["OSC の後の別の ESC", "a\u001B]0;hello\u001B[mb"],
    ["APC の後の別の ESC", "a\u001B_hello\u001B[mb"],
    ["CSI の後の別の ESC", "a\u001B[3\u001B[mb"],
    ["中間の文字の後の別の ESC", "a\u001B(\u001B[mb"],
    ["ST と U+009C", "a\u001BPq\u001B\\\u001B]t\u009C\u001B[31mb\r\nc"],
  ])("%s は、どの位置で 2 つに分けても、1 回で届いたときと同じ行になる", (_, text) => {
    const spans = (buffer: LogBuffer) => buffer.lines.map((line) => line.spans);
    const whole = spans(output(text));
    const split = Array.from({ length: text.length + 1 }, (__, at) =>
      spans(output(text.slice(0, at), text.slice(at))),
    );
    expect(split).toStrictEqual(split.map(() => whole));
  });

  it.each([
    ["CR の後の行の消去", "50%\r\u001B[K\n", ""],
    ["行の先頭への移動の後の行の消去", "x\u001B[1G\u001B[0K\n", ""],
    ["バックスペースの後の上書き", "|\b/\b-", "-"],
    ["バックスペースの後の行の消去", "abc\b\u001B[K", "ab"],
    ["バックスペースだけ", "ab\b", "ab"],
    ["行の先頭より前のバックスペース", "a\b\b\bz", "z"],
    ["改行の後のバックスペース", "ab\b\nc", "ab"],
  ])("%s は、端末の最後の状態を残す", (_, text, first) => {
    expect(texts(output(text))[0]).toBe(first);
  });

  it("交互に届く途中の制御の列は、source ごとにつなぐ", () => {
    const buffer = interleaved([0, "\u001B[3"], [1, "\u001B[4"], [0, "1ma"], [1, "2mb"]);
    expect(buffer.lines.map((line) => line.spans)).toStrictEqual([
      [{ color: 1, text: "a" }],
      [{ background: 2, text: "b" }],
    ]);
  });

  it("ほかの source のコマンドの行は、書いている途中の行を閉じない", () => {
    const buffer = appendLog(output("ha"), { kind: "command", text: "b", source: 1 }, 1);
    const next = appendLog(buffer, { kind: "output", text: "lf", source: 0 }, 2);
    expect(texts(next)).toStrictEqual(["half", "b"]);
  });

  it("失敗の行は、同じ source の書いている途中の行と解析の状態を捨てる", () => {
    const buffer = appendLog(
      output("\u001B[31mhalf"),
      { kind: "error", text: "failed", source: 0 },
      1,
    );
    const next = appendLog(buffer, { kind: "output", text: "after", source: 0 }, 2);
    expect(texts(next)).toStrictEqual(["half", "failed", "after"]);
    expect(next.lines.at(-1)?.spans).toStrictEqual([{ text: "after" }]);
  });

  it("source の状態を捨てても、行とほかの source の状態は残す", () => {
    const buffer = interleaved([0, "\u001B[31mhalf"], [1, "\u001B[3"]);
    const next = dropStream(buffer, 0);
    expect({ lines: next.lines, sources: [...next.streams.keys()] }).toStrictEqual({
      lines: buffer.lines,
      sources: [1],
    });
    expect(next.lines).toBe(buffer.lines);
    expect(dropStream(next, 0)).toBe(next);
  });

  it.each([
    ["改行", "\n", 0],
    ["CR と行の消去", "\r\u001B[2K", 0],
    ["文字", "c", 1],
  ])("途中の行が上限で消えた後の%sで足す行は、文字のときの 1 行だけである", (_, text, added) => {
    const full = interleaved([0, "a"], [1, "b\n".repeat(MAX_LOG_LINES)]);
    const next = appendLog(full, { kind: "output", text, source: 0 }, 9);
    expect(next.nextId - full.nextId).toBe(added);
  });

  const full = "x".repeat(MAX_LINE_LENGTH);

  it.each([
    ["上限ちょうど", [full], full],
    ["上限を超えた分", [`${full}yz`, "w\u001B[31mv"], `${full}…`],
    ["上限を超えた後の改行", [`${full}y\nz`], `${full}…`],
    ["上限を超えた後の CR", [`${full}y\rnew`], "new"],
    ["上限を超えた後の行の消去", [`${full}y\u001B[2Kz`], "z"],
    ["上限を超えた後のバックスペース", [`${full}y\b`, "z"], `${full.slice(1)}z`],
    ["上限の境目の絵文字", [`${full.slice(1)}😀z`], `${full.slice(1)}😀…`],
  ])("%s は、1 行の上限に収める", (_, chunks, first) => {
    expect(texts(output(...chunks))[0]).toBe(first);
  });

  it("上限を超えた後の色の制御と改行も読む", () => {
    const buffer = output(`${full}y\u001B[31m\nred`);
    expect(buffer.lines[1]?.spans).toStrictEqual([{ color: 1, text: "red" }]);
  });

  it(`行は新しいほうから ${MAX_LOG_LINES} 行だけ残す`, () => {
    const all = Array.from({ length: MAX_LOG_LINES + 2 }, (_, index) => `${index}\n`).join("");
    const kept = texts(output(all));
    expect([kept.length, kept[0]]).toStrictEqual([MAX_LOG_LINES, "2"]);
  });
});
