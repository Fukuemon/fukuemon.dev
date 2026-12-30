/** 色。数値は 256 色の表の番号（0〜15 はテーマの色）で、文字列は #rrggbb である。 */
export type LogColor = number | string;

/** ログの 1 行の中の、同じ見た目の文字の並び。 */
export type LogSpan = { text: string; color?: LogColor; background?: LogColor; bold?: boolean };

/** kind の command は起動するコマンドの行、error は失敗した終了の行、output はコマンドの出力の行である。time は行を出し始めた時刻（ms）である。 */
export type LogLine = {
  id: number;
  time: number;
  kind: "command" | "output" | "error";
  spans: readonly LogSpan[];
};

/** source は、行を出すコマンドを区別する番号である。 */
export type LogEntry = { kind: LogLine["kind"]; text: string; source: number };

type Style = Omit<LogSpan, "text">;

/** 中身を保存せずに終端まで読み飛ばす、長い制御の列の種類。 */
type Skip = "csi" | "escape" | "osc" | "string";

/** コマンドごとの、書いている途中の行と解析の状態。 */
type Stream = {
  /** 改行の前の行の ID。上限で消えた後も残り、次の文字で新しい行を作る。 */
  lineId?: number | undefined;
  /** 真なら、次の文字で行を書き直す。 */
  rewrite: boolean;
  /** 書いている途中の行の文字数。末尾の … は数えない。 */
  length: number;
  /** 行が上限を超えて、末尾に … を付けたか。 */
  cut: boolean;
  /** バックスペースで戻った文字数。次の文字は、行の末尾のこの数を置き換える。 */
  back: number;
  style: Style;
  /** 出力の切れ目で途中になった制御の列。次の出力の前に足す。 */
  partial: string;
  skip?: Skip | undefined;
};

/** lines の ID は連続する。streams は source ごとの状態である。 */
export type LogBuffer = {
  lines: readonly LogLine[];
  streams: ReadonlyMap<number, Stream>;
  nextId: number;
};

/** ログに残す行の数の上限。超えた分は、古い行から捨てる。 */
export const MAX_LOG_LINES = 1000;
/** 出力の 1 行に残す文字（コードポイント）の数。超えた分は捨てて、末尾に … を 1 つ付ける。 */
export const MAX_LINE_LENGTH = 10_000;
const ELLIPSIS = "\u2026";

/** 行も解析の状態も無い、ログの最初の値。 */
export const emptyLog: LogBuffer = { lines: [], streams: new Map(), nextId: 0 };

const newStream: Stream = {
  length: 0,
  cut: false,
  rewrite: false,
  back: 0,
  style: {},
  partial: "",
};

const ESC = "\u001B";
const BEL = "\u0007";
/** 途中の制御の列を打ち切る CAN と SUB、8 ビットの ST（U+009C）。 */
// constraint: xterm.js と同じく、U+009C はどの列の途中でも列を終える(出典: @xterm/xterm の src/common/parser/EscapeSequenceParser.ts)
const ABORT = "\u0018\u001A\u009C";
/** 別の ESC。その ESC から次の列を読む。\\ が続くときは終端（ST）である。 */
const NEXT_ESC = `(?=${ESC}[^\\\\])`;
const ST = `${ESC}\\\\`;

// constraint: CSI は ESC [ の後に引数と中間の文字が続き、0x40〜0x7E の 1 文字で終わる。OSC は BEL か ST、DCS、APC、PM、SOS は ST で終わる。ここの ST は ESC \ で、U+009C は ABORT に含める(出典: https://invisible-island.net/xterm/ctlseqs/ctlseqs.html)
const TOKEN = new RegExp(
  [
    `${ESC}\\[[0-?]*[ -/]*(?:[@-~${ABORT}]|(?=${ESC}))`,
    `${ESC}\\][^${BEL}${ABORT}${ESC}]*(?:[${BEL}${ABORT}]|${ST}|${NEXT_ESC})`,
    `${ESC}[PX^_][^${ABORT}${ESC}]*(?:[${ABORT}]|${ST}|${NEXT_ESC})`,
    `${ESC}[ -/]+(?:[0-~${ABORT}]|(?=${ESC}))`,
    `${ESC}(?![\\[\\]PX^_])[0-~]`,
    "[\\r\\n]",
    "[^\\u0000-\\u0008\\u000A-\\u001F\\u007F]+",
    "[\\s\\S]",
  ].join("|"),
  "gu",
);
const PARTIAL = new RegExp(
  `${ESC}(?:\\[[0-?]*[ -/]*|\\][^${BEL}${ABORT}${ESC}]*${ESC}?|[PX^_][^${ABORT}${ESC}]*${ESC}?|[ -/]*)$`,
  "u",
);
/** 途中の制御の列を保存する上限。超えた列は、終端まで読み飛ばす。 */
const MAX_PARTIAL = 4096;
const SKIP_END: Record<Skip, RegExp> = {
  csi: new RegExp(`[@-~${ABORT}]|(?=${ESC})`, "u"),
  escape: new RegExp(`[0-~${ABORT}]|(?=${ESC})`, "u"),
  osc: new RegExp(`[${BEL}${ABORT}]|${ST}|${NEXT_ESC}`, "u"),
  string: new RegExp(`[${ABORT}]|${ST}|${NEXT_ESC}`, "u"),
};

const skipKind = (partial: string): Skip => {
  const introducer = partial.charAt(1);
  if (introducer === "[") return "csi";
  if (introducer === "]") return "osc";
  return "PX^_".includes(introducer) ? "string" : "escape";
};

const FOREGROUND = 30;
const BACKGROUND = 40;
const BRIGHT_FOREGROUND = 90;
const BRIGHT_BACKGROUND = 100;
const COLORS = 8;
const EXTENDED = 38;
const EXTENDED_BACKGROUND = 48;
const EXTENDED_UNDERLINE = 58;
const DEFAULT_FOREGROUND = 39;
const DEFAULT_BACKGROUND = 49;
const BOLD = 1;
const NORMAL_WEIGHT = 22;
/** 拡張した色の指定の 2 つ目の値。 */
const PALETTE_MODE = 5;
const RGB_MODE = 2;
const MAX_CHANNEL = 255;
const HEX = 16;
const HEX_DIGITS = 2;
const CHANNELS = 3;
/** 38;5;n と 38;2;r;g;b が、38 の後に使う引数の個数。 */
const PALETTE_ARGS = 2;
const RGB_ARGS = 4;
/** 1 つのコードポイントが使う UTF-16 の単位の数の上限。 */
const UNITS_PER_CODE_POINT = 2;
/** CSI の先頭の ESC と [ の文字数。 */
const CSI_PREFIX = 2;
// constraint: ? や > の付く m は、色と太字の指定ではない
const SGR_PARAMS = /^[\d;:]*$/;

const toHexColor = (channels: readonly number[]) =>
  `#${Array.from({ length: CHANNELS }, (_, index) =>
    Math.min(channels[index] ?? 0, MAX_CHANNEL)
      .toString(HEX)
      .padStart(HEX_DIGITS, "0"),
  ).join("")}`;

const paletteColor = (index: number | undefined) =>
  index !== undefined && index <= MAX_CHANNEL ? index : undefined;

/** 38、48、58 の色の指定を読む。used は、; で区切った後ろの引数のうち、色の指定に使った個数である。 */
function extendedColor(params: readonly (readonly number[])[], index: number) {
  const [, mode, ...rest] = params[index] ?? [];
  if (mode !== undefined) {
    // constraint: : の区切りの RGB は、xterm と同じく色空間の次の 3 個を読む
    const color =
      mode === PALETTE_MODE
        ? paletteColor(rest[0])
        : mode === RGB_MODE
          ? toHexColor(rest.slice(1))
          : undefined;
    return { color, used: 0 };
  }
  const [modeArg, ...values] = params
    .slice(index + 1, index + 1 + RGB_ARGS)
    .map((param) => param[0]);
  if (modeArg === PALETTE_MODE) return { color: paletteColor(values[0]), used: PALETTE_ARGS };
  if (modeArg === RGB_MODE) {
    return { color: toHexColor(values.map((value) => value ?? 0)), used: RGB_ARGS };
  }
  return { color: undefined, used: 1 };
}

const within = (code: number, base: number) => code >= base && code < base + COLORS;

/** SGR の引数で見た目を変える。 */
function applyStyle(style: Style, sgr: string): Style {
  const params = sgr.split(";").map((param) => param.split(":").map(Number));
  let next = { ...style };
  for (let index = 0; index < params.length; index++) {
    const code = params[index]?.[0] ?? 0;
    if (code === 0) next = {};
    else if (code === BOLD) next.bold = true;
    else if (code === NORMAL_WEIGHT) delete next.bold;
    else if (code === DEFAULT_FOREGROUND) delete next.color;
    else if (code === DEFAULT_BACKGROUND) delete next.background;
    else if (within(code, FOREGROUND)) next.color = code - FOREGROUND;
    else if (within(code, BRIGHT_FOREGROUND)) next.color = code - BRIGHT_FOREGROUND + COLORS;
    else if (within(code, BACKGROUND)) next.background = code - BACKGROUND;
    else if (within(code, BRIGHT_BACKGROUND)) next.background = code - BRIGHT_BACKGROUND + COLORS;
    else if (code === EXTENDED || code === EXTENDED_BACKGROUND || code === EXTENDED_UNDERLINE) {
      const { color, used } = extendedColor(params, index);
      index += used;
      if (color === undefined) continue;
      if (code === EXTENDED) next.color = color;
      else if (code === EXTENDED_BACKGROUND) next.background = color;
    }
  }
  return next;
}

const sameStyle = (a: Style, b: Style) =>
  a.color === b.color && a.background === b.background && a.bold === b.bold;

type DraftLine = Omit<LogLine, "spans"> & { spans: LogSpan[] };

/** 末尾の count 文字を消す。 */
function dropTail(spans: LogSpan[], count: number) {
  let rest = count;
  while (rest > 0) {
    const last = spans.pop();
    if (!last) return;
    const characters = Array.from(last.text);
    if (characters.length > rest) {
      spans.push({ ...last, text: characters.slice(0, -rest).join("") });
    }
    rest -= characters.length;
  }
}

/**
 * 1 回の出力で変える行の並び。行は連続する ID で引く。
 * 変える行は 1 度だけ複製し、変えない行は元の参照のままにして、描き直さなくてよいことを分かるようにする。
 */
function createDraft(buffer: LogBuffer, time: number) {
  const lines = [...buffer.lines];
  const owned = new Map<number, DraftLine>();
  let { nextId } = buffer;
  const push = (kind: LogLine["kind"], spans: LogSpan[]) => {
    const line = { id: nextId++, time, kind, spans };
    lines.push(line);
    owned.set(line.id, line);
    return line;
  };
  /** 行が上限で消えていれば undefined。 */
  const edit = (id: number | undefined): DraftLine | undefined => {
    if (id === undefined) return undefined;
    const own = owned.get(id);
    if (own) return own;
    const index = id - (lines[0]?.id ?? 0);
    const line = lines[index];
    if (!line) return undefined;
    const copy = { ...line, spans: [...line.spans] };
    lines[index] = copy;
    owned.set(id, copy);
    return copy;
  };
  const finish = (streams: LogBuffer["streams"]): LogBuffer => {
    lines.splice(0, Math.max(0, lines.length - MAX_LOG_LINES));
    return { lines, streams, nextId };
  };
  return { push, edit, finish };
}

type Draft = ReturnType<typeof createDraft>;

/** 戻った位置から後ろを消す。上限で付けた … も消す。 */
function dropBack(line: DraftLine, stream: Stream) {
  if (stream.back === 0) return;
  if (stream.cut) dropTail(line.spans, 1);
  dropTail(line.spans, stream.back);
  stream.length -= stream.back;
  stream.back = 0;
  stream.cut = false;
}

function clearLine(line: DraftLine, stream: Stream) {
  line.spans.length = 0;
  stream.length = 0;
  stream.cut = false;
  stream.rewrite = false;
  stream.back = 0;
}

function addSpan(spans: LogSpan[], text: string, style: Style) {
  const last = spans.at(-1);
  if (last && sameStyle(last, style)) {
    spans[spans.length - 1] = { ...last, text: last.text + text };
  } else spans.push({ ...style, text });
}

function writeText(draft: Draft, stream: Stream, text: string) {
  let line = draft.edit(stream.lineId);
  if (!line) {
    line = draft.push("output", []);
    stream.lineId = line.id;
    clearLine(line, stream);
  }
  if (stream.rewrite) clearLine(line, stream);
  else dropBack(line, stream);
  if (stream.cut) return;
  const room = MAX_LINE_LENGTH - stream.length;
  // constraint: 1 文字は UTF-16 で 2 個までなので、この長さで切れば、上限を超えるかを判定できる
  const characters = Array.from(text.slice(0, (room + 1) * UNITS_PER_CODE_POINT));
  stream.cut = characters.length > room;
  stream.length += Math.min(characters.length, room);
  addSpan(
    line.spans,
    stream.cut ? `${characters.slice(0, room).join("")}${ELLIPSIS}` : text,
    stream.style,
  );
}

function backspace(draft: Draft, stream: Stream) {
  if (stream.rewrite || !draft.edit(stream.lineId)) return;
  stream.back = Math.min(stream.back + 1, stream.length);
}

/** 行の消去（K）。2 は行の全部を、0 はカーソルから後ろを消す。 */
function eraseLine(draft: Draft, stream: Stream, params: string) {
  const whole = params === "2";
  const toEnd = params === "" || params === "0";
  if (!whole && !toEnd) return;
  const line = draft.edit(stream.lineId);
  if (!line) return;
  if (whole || stream.rewrite) clearLine(line, stream);
  else dropBack(line, stream);
}

function control(draft: Draft, stream: Stream, sequence: string) {
  const final = sequence.at(-1);
  const params = sequence.slice(CSI_PREFIX, -1);
  if (final === "m") {
    if (SGR_PARAMS.test(params)) stream.style = applyStyle(stream.style, params);
  } else if (final === "G" && (params === "" || params === "0" || params === "1")) {
    stream.rewrite = stream.lineId !== undefined;
    stream.back = 0;
  } else if (final === "K") eraseLine(draft, stream, params);
}

function readToken(draft: Draft, stream: Stream, token: string) {
  if (token === "\n") {
    if (stream.lineId === undefined) draft.push("output", []);
    stream.lineId = undefined;
    stream.rewrite = false;
    stream.back = 0;
  } else if (token === "\r") {
    stream.rewrite = stream.lineId !== undefined;
    stream.back = 0;
  } else if (token === "\b") backspace(draft, stream);
  else if (token.startsWith(`${ESC}[`)) control(draft, stream, token);
  else if (token === "\t" || (token >= " " && token !== "\u007F")) writeText(draft, stream, token);
}

/** 読み飛ばしの途中なら終端まで捨てて、残りを返す。終端が無ければ、ST の先頭になり得る末尾の ESC だけを残す。 */
function skipSequence(stream: Stream, text: string): string {
  if (!stream.skip) return text;
  const end = SKIP_END[stream.skip].exec(text);
  if (!end) return text.endsWith(ESC) ? ESC : "";
  stream.skip = undefined;
  return text.slice(end.index + end[0].length);
}

function readOutput(draft: Draft, stream: Stream, chunk: string) {
  const text = skipSequence(stream, stream.partial + chunk);
  if (stream.skip) {
    stream.partial = text;
    return;
  }
  const partial = PARTIAL.exec(text)?.[0] ?? "";
  const end = text.length - partial.length;
  // constraint: 切る前の全文に当てる。前の列が次の ESC で打ち切られることを、次の列が途中でも判定する
  for (const match of text.matchAll(TOKEN)) {
    if (match.index >= end) break;
    readToken(draft, stream, match[0]);
  }
  stream.partial = partial;
  if (partial.length > MAX_PARTIAL) {
    stream.skip = skipKind(partial);
    stream.partial = partial.endsWith(ESC) ? ESC : "";
  }
}

/** source の書いている途中の行と解析の状態を捨てる。行は残し、lines の参照も変えない。 */
export function dropStream(buffer: LogBuffer, source: number): LogBuffer {
  if (!buffer.streams.has(source)) return buffer;
  const streams = new Map(buffer.streams);
  streams.delete(source);
  return { ...buffer, streams };
}

/**
 * ログに出力を足して、行の並びにする。output は改行で行を分け、ほかの kind は 1 行を足す。
 * 書いている途中の行と解析の状態は source ごとに持ち、ほかの source の出力で変えない。error は、その source の状態を捨てる。
 * CR と行の先頭への移動の後の文字は、同じ行を書き直す。出力の 1 行は MAX_LINE_LENGTH 文字までにする。色と太字は解除の制御が出るまで続き、ほかの制御の文字は捨てる。
 * 行は新しいほうから MAX_LOG_LINES 行だけ残す。
 */
export function appendLog(buffer: LogBuffer, entry: LogEntry, time: number): LogBuffer {
  const draft = createDraft(buffer, time);
  const streams = new Map(buffer.streams);
  if (entry.kind === "output") {
    const stream = { ...(streams.get(entry.source) ?? newStream) };
    readOutput(draft, stream, entry.text);
    streams.set(entry.source, stream);
  } else {
    draft.push(entry.kind, [{ text: entry.text }]);
    if (entry.kind === "error") streams.delete(entry.source);
  }
  return draft.finish(streams);
}
