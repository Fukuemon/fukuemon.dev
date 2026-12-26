import type { BackendProcess } from "./backend";
import type { ProcessInfo } from "./types";

/** 記録の行を出したプロセス。サーバーの名前に、起動のコマンドの名前を使う。 */
export type RecordSource = Pick<ProcessInfo, "kind" | "name">;

/** どの記録の行にも共通する先頭の文字列。先頭を探すときは、この文字列を 1 回だけ探し、見つけた位置で種類を見分ける。 */
const COMMON_HEAD = "@@fd:";

/** preload が HTTP 記録の行の先頭に付ける文字列。guest/http-trace.cjs と同じ値にする (packages/node-runtime/DesignDoc.md の「記録」)。 */
export const HTTP_PREFIX = `${COMMON_HEAD}http `;
/** preload がコンソール記録の行の先頭に付ける文字列。guest/console-trace.cjs と同じ値にする (packages/node-runtime/DesignDoc.md の「記録」)。 */
export const CONSOLE_PREFIX = `${COMMON_HEAD}console `;

/** 記録の行の種類。行の先頭で見分ける。 */
export type RecordKind = "http" | "console";

const PREFIXES: readonly (readonly [RecordKind, string])[] = [
  ["http", HTTP_PREFIX],
  ["console", CONSOLE_PREFIX],
];

/** text に最初に現れる記録の行の先頭と、その位置。 */
function findPrefix(text: string): { at: number; kind: RecordKind; prefix: string } | undefined {
  for (let at = text.indexOf(COMMON_HEAD); at !== -1; at = text.indexOf(COMMON_HEAD, at + 1)) {
    for (const [kind, prefix] of PREFIXES) {
      if (text.startsWith(prefix, at)) return { at, kind, prefix };
    }
  }
  return undefined;
}

/** 出力の末尾が記録の行の先頭の途中で切れたときに、続きを待つ時間。続きが来なければ、端末に出す。 */
const HOLD_MS = 50;

const CHARS_PER_KIB = 1024;
const MAX_LINE_CHARS_MIB = 4;
/** 記録の行の先頭が見つかってから、改行を待つ文字数の上限。超えたら、記録の行ではないとみなして端末に出す。 */
const MAX_LINE_CHARS = MAX_LINE_CHARS_MIB * CHARS_PER_KIB * CHARS_PER_KIB;

/** text の末尾が、どれかの prefix の先頭の何文字と一致するか。prefix の全体と一致するときは数えない。 */
function partialPrefixLength(text: string): number {
  let longest = 0;
  for (const [, prefix] of PREFIXES) {
    for (let length = Math.min(prefix.length - 1, text.length); length > longest; length--) {
      if (text.endsWith(prefix.slice(0, length))) {
        longest = length;
        break;
      }
    }
  }
  return longest;
}

/**
 * text から、改行までそろった記録の行を onLine に渡し、端末に出す文字と手元に置く文字に分ける。
 * waitingForEnd は、記録の行の先頭が届き、改行を待っていることを表す。そのときは、先頭の途中で切れたものと違い、待つ時間を決めない。
 */
function takeRecordLines(
  text: string,
  onLine: (line: string, kind: RecordKind) => void,
): { out: string; held: string; waitingForEnd: boolean } {
  let rest = text;
  let out = "";
  for (;;) {
    const found = findPrefix(rest);
    if (found === undefined) break;
    const { at, kind, prefix } = found;
    const end = rest.indexOf("\n", at);
    if (end === -1) {
      if (rest.length - at > MAX_LINE_CHARS) break;
      return { out: out + rest.slice(0, at), held: rest.slice(at), waitingForEnd: true };
    }
    out += rest.slice(0, at);
    onLine(rest.slice(at + prefix.length, end).replace(/\r$/, ""), kind);
    rest = rest.slice(end + 1);
  }
  const keep = partialPrefixLength(rest);
  return {
    out: out + rest.slice(0, rest.length - keep),
    held: rest.slice(rest.length - keep),
    waitingForEnd: false,
  };
}

/**
 * プロセスの出力から、記録の行を抜き出す。onText には記録の行を除いた出力を、onLine には記録の行の先頭を除いた中身と、行の種類を渡す。
 * 記録の行は、出力の途中で切れて届くので、先頭か改行が届くまで手元に置く。先頭の途中で切れたものは、HOLD_MS の後に端末に出す。
 *
 * @param onText - 記録の行を除いた通常の出力を受け取る関数
 * @param onLine - 記録の行の本文と種類を受け取る関数
 * @returns 出力チャンクの投入（`push`）、終了時の掃き出し（`flush`）、購読解除時の破棄（`discard`）を持つフィルタ
 */
export function createRecordLineFilter(
  onText: (text: string) => void,
  onLine: (line: string, kind: RecordKind) => void,
) {
  let held = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  let discarded = false;

  const stopTimer = () => {
    clearTimeout(timer);
    timer = undefined;
  };

  const release = () => {
    timer = undefined;
    if (held === "" || discarded) return;
    const text = held;
    held = "";
    onText(text);
  };

  const push = (chunk: string) => {
    stopTimer();
    const text = held + chunk;
    held = "";
    const taken = takeRecordLines(text, onLine);
    held = taken.held;
    if (taken.out !== "") onText(taken.out);
    if (!taken.waitingForEnd && held !== "") timer = setTimeout(release, HOLD_MS);
  };

  return {
    push,
    /** 手元に置いた出力を、記録の行でなかったものとして端末に出す。プロセスが終わったときに呼ぶ。 */
    flush: () => {
      stopTimer();
      release();
    },
    /** 手元に置いた出力を捨て、この後の flush でも渡さない。購読を外したときに呼ぶ。 */
    discard: () => {
      stopTimer();
      held = "";
      discarded = true;
    },
  };
}

/**
 * process の出力から記録の行を除き、onLine に渡す。購読ごとに、行を抜き出す処理を 1 つ作るので、購読は 1 つだけにする。
 * プロセスが終わったときは、手元に置いた出力を、記録の行でなかったものとして購読した側に渡す。購読を外したときは捨てる。
 * 購読した側は、exit が解決した後に購読を外す。先に外すと、終わる直前の出力が捨てられる。
 *
 * @param process - 元のバックエンドのプロセス
 * @param onLine - 抜き出した記録の行の本文と種類を受け取る関数
 * @returns 出力から記録の行を除いた `BackendProcess`
 */
export function withoutRecordLines(
  process: BackendProcess,
  onLine: (line: string, kind: RecordKind) => void,
): BackendProcess {
  const subscribe = (onChunk: (chunk: string) => void) => {
    const filter = createRecordLineFilter(onChunk, onLine);
    void process.exit.then(filter.flush, filter.flush);
    const stop = process.output.subscribe(filter.push);
    return () => {
      filter.discard();
      stop();
    };
  };
  return { ...process, output: { subscribe } };
}
