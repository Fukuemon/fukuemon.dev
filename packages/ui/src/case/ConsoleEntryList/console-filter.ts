import type { ConsoleEntry, ConsoleLevel } from "./ConsoleEntryList";

/** 全てのログレベル。絞り込みに並べる順である。 */
export const LEVELS: readonly ConsoleLevel[] = ["debug", "log", "info", "warn", "error"];

/** 選んだログレベルの行と、ログレベルごとの行の数。行の数は、絞り込む前の全ての行を数える。 */
export const filterEntries = (
  entries: readonly ConsoleEntry[],
  levels: ReadonlySet<ConsoleLevel>,
): { visible: ConsoleEntry[]; counts: Record<ConsoleLevel, number> } => {
  const visible: ConsoleEntry[] = [];
  const counts: Record<ConsoleLevel, number> = { debug: 0, log: 0, info: 0, warn: 0, error: 0 };
  for (const entry of entries) {
    counts[entry.level] += 1;
    if (levels.has(entry.level)) visible.push(entry);
  }
  return { visible, counts };
};

/** level の選びを入れ替えた新しい集合を返す。元の集合は変えない。 */
export const toggleLevel = (
  levels: ReadonlySet<ConsoleLevel>,
  level: ConsoleLevel,
): ReadonlySet<ConsoleLevel> => {
  const next = new Set(levels);
  if (next.has(level)) next.delete(level);
  else next.add(level);
  return next;
};

/** Tab のキーで止まる行の id。止まっていた行が見えなくなったときは、一番新しい行にする。 */
export const resolveTabStopId = (
  visible: readonly ConsoleEntry[],
  focusedId: string | undefined,
): string | undefined =>
  visible.some((entry) => entry.id === focusedId) ? focusedId : visible.at(-1)?.id;
