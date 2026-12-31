import type { ConsoleRecord, NodeRuntime } from "@fukuemon/node-runtime";

type ConsoleStore = NodeRuntime["consoleEntries"];

/** 記録の store ごとの、読んだ記録の ID。 */
type SeenRecords = WeakMap<ConsoleStore, ReadonlySet<string>>;

/** 読んだ記録をまだ持たない入れ物を作る。 */
export const createSeenRecords = (): SeenRecords => new WeakMap();

const isError = (record: ConsoleRecord) => record.level === "error";

/** records の ID と、known に無い error の件数。 */
function readRecords(records: readonly ConsoleRecord[], known: ReadonlySet<string>) {
  const ids = new Set<string>();
  let count = 0;
  for (const record of records) {
    ids.add(record.id);
    if (isError(record) && !known.has(record.id)) count += 1;
  }
  return { ids, count };
}

/** store の今の記録を読み、seen に無い error の件数を知らせる。 */
function readInto(store: ConsoleStore, seen: SeenRecords, onErrors: (count: number) => void) {
  const { ids, count } = readRecords(store.getSnapshot(), seen.get(store) ?? new Set());
  seen.set(store, ids);
  if (count > 0) onErrors(count);
}

/**
 * store の記録を今と変わるたびに読み、seen に無い error の件数を知らせる。
 * 記録は上限を超えると古いものが捨てられるので、長さの差でなく ID で比べる。
 *
 * @param store - コンソールの記録
 * @param seen - 読んだ記録の ID。見張りをやめて始め直しても、同じ記録を数え直さないために、呼ぶ側が持つ
 * @param onErrors - 新しい error があるときに、その件数を渡して呼ぶ
 * @returns 見張りをやめる関数
 */
export function watchNewErrors(
  store: ConsoleStore,
  seen: SeenRecords,
  onErrors: (count: number) => void,
): () => void {
  // constraint: 起動し直した store は、購読の前に届いた記録を持つことがあるので、購読してすぐ 1 回読む
  const stop = store.subscribe(() => readInto(store, seen, onErrors));
  readInto(store, seen, onErrors);
  return stop;
}
