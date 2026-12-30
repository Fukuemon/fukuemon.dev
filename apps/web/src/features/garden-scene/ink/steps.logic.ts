/** 組み立ての段。yield は止まれる点を示すだけで、メインスレッドを空けるかは呼ぶ側の `runSteps` が決める */
export type Steps<T> = Generator<void, T, void>;

/** 止まらずに最後の段まで進めて、値を返す */
export function drainSteps<T>(steps: Steps<T>): T {
  let result = steps.next();
  while (!result.done) result = steps.next();
  return result.value;
}
