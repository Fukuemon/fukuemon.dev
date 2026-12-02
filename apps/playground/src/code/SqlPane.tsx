import type { SqlDatabase, SqlResponse } from "@fukuemon/sql-runtime";
import { EditorFrame } from "@fukuemon/ui";
import { useTransition } from "react";

import { SqlConsole } from "../sql-console/SqlConsole";
import { useDatabase, useRuntime, useSqlEditorHistory, useSqlQuery } from "./context";
import { SQL_STOPPED_HINT, SQL_TRANSACTION_HINT, bootFailureMessage } from "./messages";

/**
 * DB を使うプロジェクトの、SQL のペイン。Node のコードと同じ DB（ページの Web Worker の PGlite）に SQL を送る。
 * 実行環境を起動できなかったときは、理由だけを出す。
 */
export function SqlPane() {
  const { reason } = useRuntime();
  const database = useDatabase();
  if (reason !== undefined) {
    return (
      <EditorFrame
        files={[]}
        onSelect={() => undefined}
        state={{
          kind: "error",
          title: "SQL を実行できません",
          message: bootFailureMessage(reason),
        }}
        title="SQL"
      >
        {() => null}
      </EditorFrame>
    );
  }
  if (!database) return null;
  return <SqlPaneConsole database={database} />;
}

function SqlPaneConsole({ database }: { database: SqlDatabase }) {
  const [query, setQuery] = useSqlQuery();
  const [running, startRunning] = useTransition();
  const { editorStates, resets } = useSqlEditorHistory();

  const run = (sql: string) =>
    new Promise<SqlResponse>((resolve) => {
      startRunning(async () => {
        resolve(await database.run(sql));
      });
    });

  return (
    <SqlConsole
      dense
      editorStates={editorStates}
      resets={resets}
      fileName="query.sql"
      onChange={setQuery}
      runVariant="secondary"
      onRun={run}
      running={running}
      status={database.status}
      stoppedHint={SQL_STOPPED_HINT}
      transactionHint={SQL_TRANSACTION_HINT}
      value={query}
    />
  );
}
