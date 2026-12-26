import type { OutputLog } from "./types";

/** chunk ごとに上限で切ると、上限に達した後は毎回 maxChars 文字を写すので、上限の 2 倍を超えたときだけ切る。 */
const TRIM_THRESHOLD_FACTOR = 2;

const CHARS_PER_KIB = 1024;
/** 1 つの出力の記録が持つ上限。超えたときは、古い側から捨てる。 */
const MAX_OUTPUT_CHARS = CHARS_PER_KIB * CHARS_PER_KIB;

/** 追記（`append`）が可能な `OutputLog`。 */
export type WritableOutputLog = OutputLog & { append: (chunk: string) => void };

/**
 * 文字列の出力を上限文字数まで保持し、追記ごとに購読者へ流す出力ログを作る。
 * 上限を超えた分は古い側から切り捨てる。
 *
 * @param maxChars - 保持する最大文字数。省くと `MAX_OUTPUT_CHARS`（1 Mi 文字）
 * @returns 読み出し・購読・追記ができる出力ログ
 * @example
 * const log = createOutputLog();
 * const stop = log.subscribe((chunk) => console.log(chunk));
 * log.append("ready\n");
 * log.read(); // => "ready\n"
 * stop();
 */
export function createOutputLog(maxChars = MAX_OUTPUT_CHARS): WritableOutputLog {
  let text = "";
  const listeners = new Set<(chunk: string) => void>();
  const trim = () => {
    if (text.length > maxChars) text = text.slice(text.length - maxChars);
  };
  return {
    read: () => {
      trim();
      return text;
    },
    subscribe: (onChunk) => {
      listeners.add(onChunk);
      return () => listeners.delete(onChunk);
    },
    append: (chunk) => {
      text += chunk;
      if (text.length > maxChars * TRIM_THRESHOLD_FACTOR) trim();
      for (const listener of listeners) listener(chunk);
    },
  };
}
