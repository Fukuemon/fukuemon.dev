import { readSchema } from "@fukuemon/sql-runtime";
import type { WorkerSqlDatabase } from "@fukuemon/sql-runtime/worker";
import { EditorFrame } from "@fukuemon/ui";
import { useCallback } from "react";

import { ErDiagram } from "../../../shared/sql/tables/ErDiagram";
import { useStore } from "../../../shared/store/useStore";
import { isHeldElsewhere } from "../../../shared/sql/database-access.logic";
import { takeoverOf } from "../../../shared/sql/takeover.adapter";
import { useTakeoverState } from "../../../shared/sql/useTakeover";
import { useDatabase, useRuntime, useSqlEditorHistory } from "../state/useRuntimeContext";
import { bootFailureMessage } from "../session/messages.logic";

/** 読み込みを待つ間の、ER 図のペイン。 */
export const erFallback = (
  <EditorFrame files={[]} onSelect={() => undefined} state={{ kind: "pending" }} title="ER 図">
    {() => null}
  </EditorFrame>
);

/**
 * 広い配置の下のパネルの、ER 図のタブの中身。SQL のペインと同じ DB のスキーマを描き、DB を初期の状態に戻すたびに描き直す。
 * SQL はほかのタブで実行するので、実行の後は、タブを出し直したときに読み直す。実行環境を起動できなかったときは、理由だけを出す。
 */
export function ErPane() {
  const { reason } = useRuntime();
  const database = useDatabase();
  if (reason !== undefined) {
    return (
      <EditorFrame
        files={[]}
        onSelect={() => undefined}
        state={{ kind: "error", title: "ER 図を描けません", message: bootFailureMessage(reason) }}
        title="ER 図"
      >
        {() => null}
      </EditorFrame>
    );
  }
  if (!database) return null;
  return <ErPaneDiagram database={database} />;
}

function ErPaneDiagram({ database }: { database: WorkerSqlDatabase }) {
  const { resets } = useSqlEditorHistory();
  const inUse = isHeldElsewhere(useStore(database.status));
  const { count: takes } = useTakeoverState(takeoverOf(database));
  const read = useCallback(() => readSchema(database), [database]);
  return <ErDiagram inUse={inUse} owner={database} read={read} version={resets + takes} />;
}
