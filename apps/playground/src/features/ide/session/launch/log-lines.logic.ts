/** ログの 1 行の中の、同じ見た目の文字の並び。color は ANSI の 16 色の番号（0〜15）である。 */
export type LogSpan = { text: string; color?: number; bold?: boolean };

/** kind の command は起動するコマンドの行、error は失敗した終了の行、output はコマンドの出力の行である。time は行を出し始めた時刻（ms）である。 */
export type LogLine = {
  id: number;
  time: number;
  kind: "command" | "output" | "error";
  spans: readonly LogSpan[];
};

export type LogEntry = { kind: LogLine["kind"]; text: string };

type Style = Omit<LogSpan, "text">;

/** lines の最後の行が改行の前なら open が真で、次の出力をその行に続ける。rewrite が真なら、次の文字でその行を書き直す。 */
export type LogBuffer = {
  lines: readonly LogLine[];
  open: boolean;
  rewrite: boolean;
  style: Style;
  /** 出力の切れ目で途中になった制御の列。次の出力の前に足す。 */
  partial: string;
  nextId: number;
};

export const MAX_LOG_LINES = 1000;

export const emptyLog: LogBuffer = {
  lines: [],
  open: false,
  rewrite: false,
  style: {},
  partial: "",
  nextId: 0,
};

const ESC = "\u001B";
const BEL = "\u0007";

// constraint: CSI は ESC [ の後に引数と中間の文字が続き、0x40〜0x7E の 1 文字で終わる。OSC は BEL か ESC \ で終わる(出典: https://invisible-island.net/xterm/ctlseqs/ctlseqs.html)
const TOKEN = new RegExp(
  [
    `${ESC}\\[[0-?]*[ -/]*[@-~]`,
    `${ESC}\\][^${BEL}${ESC}]*(?:${BEL}|${ESC}\\\\)`,
    `${ESC}[^\\[\\]]`,
    "[\\r\\n]",
    "[^\\u0000-\\u0008\\u000A-\\u001F\\u007F]+",
    "[\\s\\S]",
  ].join("|"),
  "gu",
);
const PARTIAL = new RegExp(`${ESC}(?:\\[[0-?]*[ -/]*|\\][^${BEL}${ESC}]*${ESC}?)?$`, "u");
/** 途中の制御の列として次の出力を待つ上限。超えた列は文字として捨てる。 */
const MAX_PARTIAL = 4096;

const FOREGROUND = 30;
const BRIGHT_FOREGROUND = 90;
const COLORS = 8;
const EXTENDED = 38;
const EXTENDED_BACKGROUND = 48;
const DEFAULT_FOREGROUND = 39;
const BOLD = 1;
const NORMAL_WEIGHT = 22;
/** 拡張した色の指定の 2 つ目の引数が 256 色を示す値と、続く引数の個数。 */
const PALETTE_MODE = 5;
const PALETTE_ARGS = 2;
const RGB_ARGS = 4;
/** CSI の先頭の ESC と [ の文字数。 */
const CSI_PREFIX = 2;

/** SGR の引数で見た目を変える。背景色と 256 色と RGB の色は、表示しない。 */
function applyStyle(style: Style, params: string): Style {
  const codes = params.split(";").map(Number);
  let next = { ...style };
  for (let index = 0; index < codes.length; index++) {
    const code = codes[index] ?? 0;
    if (code === 0) next = {};
    else if (code === BOLD) next.bold = true;
    else if (code === NORMAL_WEIGHT) delete next.bold;
    else if (code === DEFAULT_FOREGROUND) delete next.color;
    else if (code >= FOREGROUND && code < FOREGROUND + COLORS) next.color = code - FOREGROUND;
    else if (code >= BRIGHT_FOREGROUND && code < BRIGHT_FOREGROUND + COLORS) {
      next.color = code - BRIGHT_FOREGROUND + COLORS;
    } else if (code === EXTENDED || code === EXTENDED_BACKGROUND) {
      // constraint: 38;5;n は 2 個、38;2;r;g;b は 4 個の引数が続く。色の番号を属性として読まない
      index += codes[index + 1] === PALETTE_MODE ? PALETTE_ARGS : RGB_ARGS;
    }
  }
  return next;
}

const sameStyle = (a: Style, b: Style) => a.color === b.color && a.bold === b.bold;

function addText(spans: readonly LogSpan[], text: string, style: Style): readonly LogSpan[] {
  const last = spans.at(-1);
  if (last && sameStyle(last, style)) {
    return [...spans.slice(0, -1), { ...last, text: last.text + text }];
  }
  return [...spans, { ...style, text }];
}

/**
 * ログに出力を足して、行の並びにする。output は改行で行を分け、ほかの kind は前の行を閉じてから 1 行を足す。
 * CR と行の先頭への移動の後の文字は、同じ行を書き直す。色と太字は解除の制御が出るまで続き、ほかの制御の文字は捨てる。
 * 行は新しいほうから MAX_LOG_LINES 行だけ残す。
 */
export function appendLog(buffer: LogBuffer, entry: LogEntry, time: number): LogBuffer {
  const lines = [...buffer.lines];
  let { open, rewrite, style, nextId } = buffer;
  const push = (kind: LogLine["kind"], spans: readonly LogSpan[]) => {
    lines.push({ id: nextId++, time, kind, spans });
  };
  if (entry.kind !== "output") {
    push(entry.kind, [{ text: entry.text }]);
    return {
      ...buffer,
      lines: lines.slice(-MAX_LOG_LINES),
      open: false,
      rewrite: false,
      style: {},
      partial: "",
      nextId,
    };
  }
  let text = buffer.partial + entry.text;
  const partial = PARTIAL.exec(text)?.[0] ?? "";
  if (partial !== "") text = text.slice(0, -partial.length);
  const write = (chunk: string) => {
    if (!open) push("output", []);
    open = true;
    const last = lines.at(-1);
    if (!last) return;
    const spans = rewrite ? [] : last.spans;
    rewrite = false;
    lines[lines.length - 1] = { ...last, spans: addText(spans, chunk, style) };
  };
  for (const [token] of text.matchAll(TOKEN)) {
    if (token === "\n") {
      if (!open) push("output", []);
      open = false;
      rewrite = false;
    } else if (token === "\r") {
      rewrite = open;
    } else if (token.startsWith(`${ESC}[`)) {
      const final = token.at(-1);
      const params = token.slice(CSI_PREFIX, -1);
      if (final === "m") style = applyStyle(style, params);
      else if (final === "G" && (params === "" || params === "0" || params === "1")) rewrite = open;
      else if (final === "K" && params === "2" && open) {
        rewrite = false;
        const last = lines.at(-1);
        if (last) lines[lines.length - 1] = { ...last, spans: [] };
      }
    } else if (token === "\t" || token >= " ") {
      if (token !== "\u007F") write(token);
    }
  }
  return {
    lines: lines.slice(-MAX_LOG_LINES),
    open,
    rewrite,
    style,
    partial: partial.length > MAX_PARTIAL ? "" : partial,
    nextId,
  };
}
