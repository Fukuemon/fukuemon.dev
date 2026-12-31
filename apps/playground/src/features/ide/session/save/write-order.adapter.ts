const overlaps = (a: string, b: string) =>
  a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);

const ignore = () => undefined;

/** 呼んだ順に並べたファイル操作の 1 つ。done は、成功か失敗で終わるか、捨てられると解決する。 */
type Entry = { paths: readonly string[]; done: Promise<void>; discard: () => void };

/** waiting の後に operation を始める。始める前に discard を呼ぶと、operation を呼ばずに解決する。 */
const startAfter = (waiting: Promise<unknown>, operation: () => Promise<void>) => {
  let state: "waiting" | "started" | "discarded" = "waiting";
  let resolveDiscarded: () => void = ignore;
  const discarded = new Promise<void>((resolve) => (resolveDiscarded = resolve));
  const started = waiting.then(() => {
    if (state === "discarded") return undefined;
    state = "started";
    return operation();
  });
  return {
    result: Promise.race([started, discarded]),
    discard: () => {
      if (state !== "waiting") return;
      state = "discarded";
      resolveDiscarded();
    },
  };
};

/**
 * パスが同じか配下の関係にあるファイル操作を、呼んだ順に 1 つずつ実行する順番を作る。
 */
export const createWriteOrder = () => {
  const entries = new Set<Entry>();

  /** 今ある操作のうち、paths に関わるものが終わると解決する Promise を返す。無ければ undefined を返す。 */
  const waitingFor = (paths: readonly string[]): Promise<unknown> | undefined => {
    const blockers = [...entries].filter((entry) =>
      entry.paths.some((a) => paths.some((b) => overlaps(a, b))),
    );
    return blockers.length === 0 ? undefined : Promise.all(blockers.map(({ done }) => done));
  };

  /** 関わる操作が無ければ、呼んだ時点で operation を実行する。 */
  const run = (paths: readonly string[], operation: () => Promise<void>): Promise<void> => {
    const waiting = waitingFor(paths);
    const { result, discard } = waiting
      ? startAfter(waiting, operation)
      : { result: operation(), discard: ignore };
    const entry: Entry = { paths, done: result.then(ignore, ignore), discard };
    entries.add(entry);
    void entry.done.then(() => entries.delete(entry));
    return result;
  };

  /** matches に当たるパスの操作が、待つ間に呼ばれたものを含めて無くなるまで待つ。 */
  const settled = async (matches: (path: string) => boolean): Promise<void> => {
    for (;;) {
      const pending = [...entries].filter(({ paths }) => paths.some(matches));
      if (pending.length === 0) return;
      await Promise.all(pending.map(({ done }) => done));
    }
  };

  /** まだ始めていない操作を実行せずに解決し、順番を空にする。 */
  const discard = () => {
    for (const entry of entries) entry.discard();
    entries.clear();
  };

  return { waitingFor, run, settled, discard };
};
