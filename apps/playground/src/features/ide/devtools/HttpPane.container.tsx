import type { HttpRecord } from "@fukuemon/node-runtime";
import { HttpExchangeDetail, HttpExchangeList } from "@fukuemon/ui";
import { useSyncExternalStore } from "react";

import { useRuntime, useSelection, useStartup } from "../state/useRuntimeContext";
import { actorsOf, toExchange } from "./http-view.logic";
import { bootFailureMessage } from "../session/messages.logic";

const NO_RECORDS: readonly HttpRecord[] = [];
const noRecords = { subscribe: () => () => undefined, getSnapshot: () => NO_RECORDS };

/** HTTP の記録と、起動中や起動失敗のときに一覧に出す状態。 */
export function useHttpRecords(options?: { keepsInput: boolean }) {
  const { runtime, reason } = useRuntime(options);
  const startup = useStartup();
  const store = runtime?.httpExchanges ?? noRecords;
  const records = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const pending = reason === undefined && runtime === undefined && startup.kind !== "idle";
  const state =
    reason !== undefined
      ? ({
          kind: "error",
          title: "ネットワークを記録できません",
          message: bootFailureMessage(reason),
        } as const)
      : pending
        ? ({ kind: "pending" } as const)
        : undefined;
  return { state, pending, records };
}

/** 実行環境の中のサーバーが受けた HTTP のリクエストとレスポンスを、受けた順に並べるペイン。 */
export function HttpListPane() {
  const { state, records } = useHttpRecords();
  const { selection, dispatch } = useSelection();
  return (
    <HttpExchangeList
      actors={actorsOf(records)}
      exchanges={records.map(toExchange)}
      onSelect={(id) => dispatch({ type: "select-exchange", id })}
      selectedId={selection.exchange}
      state={state}
    />
  );
}

/** HTTP の一覧で選んだ通信の、ヘッダ、Cookie、本文を出すペイン。 */
export function HttpDetailPane() {
  const { pending, records } = useHttpRecords();
  const { selection } = useSelection();
  const record = records.find((item) => item.id === selection.exchange);
  return (
    <HttpExchangeDetail
      actors={actorsOf(records)}
      exchange={record && toExchange(record)}
      state={pending ? { kind: "pending" } : undefined}
    />
  );
}
