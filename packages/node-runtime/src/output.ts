import type { OutputLog } from "./types";

const TRIM_THRESHOLD_FACTOR = 2;

/** 1 つの出力の記録が持つ上限。超えたときは、古い側から捨てる。 */
const CHARS_PER_KIB = 1024;
const MAX_OUTPUT_CHARS = CHARS_PER_KIB * CHARS_PER_KIB;

export type WritableOutputLog = OutputLog & { append: (chunk: string) => void };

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
      // chunk ごとに上限で切ると、上限に達した後は毎回 maxChars 文字を写すので、2 倍を超えたときだけ切る
      if (text.length > maxChars * TRIM_THRESHOLD_FACTOR) trim();
      for (const listener of listeners) listener(chunk);
    },
  };
}
