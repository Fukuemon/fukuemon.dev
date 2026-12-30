/**
 * run の途中に重ねて呼んだ分を、今の run の後のもう 1 回にまとめる。待ちは同時に 1 つで、呼んだ全部が同じ Promise を受け取る。
 * finish は、最後の run の結果と、最後に呼んだときの引数で 1 回だけ呼ぶ。
 */
export function coalesce<A, R, T>(
  run: () => Promise<R>,
  finish: (result: R, latest: A) => T,
): (argument: A) => Promise<T> {
  let running: Promise<T> | undefined;
  let queued: { argument: A } | undefined;
  const drain = async (first: A): Promise<T> => {
    let latest = first;
    let result: R;
    try {
      result = await run();
      while (queued) {
        latest = queued.argument;
        queued = undefined;
        result = await run();
      }
    } finally {
      running = undefined;
      queued = undefined;
    }
    // constraint: finish が同期で呼んだ分を新しい実行にするため、running を外した後に呼ぶ
    return finish(result, latest);
  };
  return (argument) => {
    if (running) queued = { argument };
    else running = drain(argument);
    return running;
  };
}
