import type { Steps } from "./ink/steps.logic";

export type StepsResult<T> =
  | { readonly kind: "done"; readonly value: T }
  | { readonly kind: "stopped" };

export type StepsContext = {
  /** 続けて実行してよい実時間（ms） */
  readonly sliceMs: number;
  readonly now: () => number;
  readonly yieldToMain: () => Promise<void>;
  /** 組み立てを止めるとき true を返す */
  readonly shouldStop: () => boolean;
};

/**
 * 段を `sliceMs` ごとにメインスレッドを空けながら進める。
 * 最初の段の前と最後の段の後にも必ず空ける。最後の段の後の処理（最初の描画）を、組み立ての段と同じタスクに入れないためである。
 * 空けた後に `shouldStop` が true なら、残りの段を実行せずに `stopped` を返す。段の例外は、そのまま呼び出し元に渡す。
 */
export async function runSteps<T>(steps: Steps<T>, ctx: StepsContext): Promise<StepsResult<T>> {
  const iterator: Iterator<void, T> = steps;
  const stop = (): StepsResult<T> => {
    iterator.return?.();
    return { kind: "stopped" };
  };
  await ctx.yieldToMain();
  if (ctx.shouldStop()) return stop();
  let sliceStart = ctx.now();
  for (;;) {
    const result = iterator.next();
    if (result.done) {
      await ctx.yieldToMain();
      return ctx.shouldStop() ? { kind: "stopped" } : { kind: "done", value: result.value };
    }
    if (ctx.now() - sliceStart >= ctx.sliceMs) {
      await ctx.yieldToMain();
      if (ctx.shouldStop()) return stop();
      sliceStart = ctx.now();
    }
  }
}

/** メインスレッドを 1 回空ける。`scheduler.yield` が無いブラウザでは `MessageChannel` を使う。どちらも隠れたタブでも進む */
export function yieldToMain(): Promise<void> {
  if ("scheduler" in globalThis && "yield" in globalThis.scheduler) {
    return globalThis.scheduler.yield();
  }
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.addEventListener(
      "message",
      () => {
        channel.port1.close();
        resolve();
      },
      { once: true },
    );
    channel.port1.start();
    channel.port2.postMessage(null);
  });
}
