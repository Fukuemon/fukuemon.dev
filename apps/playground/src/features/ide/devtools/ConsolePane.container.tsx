import type { ConsoleRecord } from "@fukuemon/node-runtime";
import { ConsoleEntryList } from "@fukuemon/ui";
import { useSyncExternalStore } from "react";

import { toEntry } from "./console-view.logic";
import { useRuntime, useStartup } from "../state/useRuntimeContext";
import { bootFailureMessage } from "../session/messages.logic";

/** 読み込みを待つ間の、コンソール。 */
export const consoleFallback = <ConsoleEntryList entries={[]} state={{ kind: "pending" }} />;

const NO_RECORDS: readonly ConsoleRecord[] = [];
const noRecords = { subscribe: () => () => undefined, getSnapshot: () => NO_RECORDS };

/** コンソールの記録と、起動中や起動失敗のときにコンソールに出す状態。 */
function useConsoleRecords() {
  const { runtime, reason } = useRuntime();
  const startup = useStartup();
  const store = runtime?.consoleEntries ?? noRecords;
  const records = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const state =
    reason !== undefined
      ? ({
          kind: "error",
          title: "コンソールを記録できません",
          message: bootFailureMessage(reason),
        } as const)
      : runtime === undefined && startup.kind !== "idle"
        ? ({ kind: "pending" } as const)
        : undefined;
  return { state, records };
}

/** コンソールの記録の件数。件数が変わらない間は、読んだコンポーネントを描き直さない。 */
export function useConsoleCount() {
  // constraint: 下のパネルのタブが読む。起動の Promise を待つと、タブの中の SQL のペインが作り直される
  const { runtime } = useRuntime({ keepsInput: true });
  const store = runtime?.consoleEntries ?? noRecords;
  return useSyncExternalStore(store.subscribe, () => store.getSnapshot().length);
}

/** Node のプロセスとプレビューのページが `console.*` で出したログを、届いた順に並べるペイン。 */
export function ConsolePane() {
  const { state, records } = useConsoleRecords();
  return (
    <ConsoleEntryList
      entries={records.map(toEntry)}
      marks={{
        levels: { "data-element": "ログレベルの絞り込み", "data-kind": "操作" },
        body: { "data-element": "コンソール" },
      }}
      state={state}
      testIds={{ levels: "playground-code-console-levels", body: "playground-code-console" }}
    />
  );
}
