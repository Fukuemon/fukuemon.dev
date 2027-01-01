import type { DatabaseStatus, SqlResponse, Store } from "@fukuemon/sql-runtime";
import { useState } from "react";

import { isDatabaseUnavailable } from "./database-access.logic";

/** 結果の表に出す、最後の実行の結果。id は実行ごとに増え、結果の表を作り直すのに使う。 */
export type ShownResult = { id: number; response: SqlResponse };

type SqlRunOptions = {
  value: string;
  running: boolean;
  onRun: (sql: string) => Promise<SqlResponse | undefined>;
  /** 渡すと、結果を持たずにこの値を返す。 */
  shown: { value: ShownResult | undefined } | undefined;
  /** 実行が終わった後に呼ぶ。 */
  onRan: () => void;
  status: Store<DatabaseStatus>;
};

/**
 * 入力欄の SQL を実行し、結果の表に出す最後の結果を返す。
 * 実行している間に呼んだ run は、何もしない。別のタブが DB を使っていて断った結果は持たない。
 */
export function useSqlRun({ value, running, onRun, shown: given, onRan, status }: SqlRunOptions) {
  const [own, setOwn] = useState<ShownResult>();

  const run = async () => {
    if (running) return;
    const response = await onRun(value);
    if (response === undefined) return;
    if (given === undefined && !isDatabaseUnavailable(status.getSnapshot()))
      setOwn((previous) => ({ id: (previous?.id ?? 0) + 1, response }));
    onRan();
  };

  return { shown: given === undefined ? own : given.value, run };
}
