import { type SqlDatabase, type SqlResponse, readSchema } from "@fukuemon/sql-runtime";
import { Button, EditorFrame } from "@fukuemon/ui";
import { useCallback, useRef, useState, useTransition } from "react";

import { ErDiagram } from "../../shared/sql-console/ErDiagram";
import { SqlConsole } from "../../shared/sql-console/SqlConsole";
import { SqlSwitch, type SqlSwitchItem } from "../../shared/sql-console/SqlSwitch";
import { TableList } from "../../shared/sql-console/TableList";
import { appendSelect, useOpenTables } from "../../shared/sql-console/tables";
import { useDatabase, useRuntime, useSqlEditorHistory, useSqlQuery } from "./context";
import { SQL_STOPPED_HINT } from "../../code/messages";
import { SQL_TRANSACTION_HINT, bootFailureMessage } from "./messages";

/**
 * DB を使うプロジェクトの、SQL のペイン。Node のコードと同じ DB（ページの Web Worker の PGlite）に SQL を送る。
 * 実行環境を起動できなかったときは、理由だけを出す。
 */
export function SqlPane({ tables }: { tables: "toggle" | "switch" }) {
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
  return <SqlPaneConsole database={database} tables={tables} />;
}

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

function ErPaneDiagram({ database }: { database: SqlDatabase }) {
  const { resets } = useSqlEditorHistory();
  const read = useCallback(() => readSchema(database), [database]);
  return <ErDiagram owner={database} read={read} version={resets} />;
}

/**
 * 広い配置では、左端の「テーブルの一覧の開閉」でテーブルの一覧を開く。初めは畳み、開閉の状態は保存しない。
 * 狭い配置では、「SQL の切り替え」で結果、テーブルの一覧、ER 図を切り替える。
 * テーブルの一覧と ER 図は、出している間だけ DB から読み、SQL を実行するか初期の状態に戻すたびに読み直す。
 */
function SqlPaneConsole({
  database,
  tables,
}: {
  database: SqlDatabase;
  tables: "toggle" | "switch";
}) {
  const [query, setQuery] = useSqlQuery();
  const [running, startRunning] = useTransition();
  const { editorStates, resets } = useSqlEditorHistory();
  const [runs, setRuns] = useState(0);
  const [isOpen, setOpen] = useState(false);
  const [switched, setSwitched] = useState<SqlSwitchItem>("result");
  const [openTables, toggleTable] = useOpenTables();
  const switchRef = useRef<HTMLDivElement>(null);
  const read = useCallback(() => readSchema(database), [database]);

  const run = (sql: string) =>
    new Promise<SqlResponse>((resolve) => {
      startRunning(async () => {
        const response = await database.run(sql);
        setRuns((count) => count + 1);
        resolve(response);
      });
    });

  const sqlConsole = (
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
  const tableList = (
    <TableList
      onPick={(table) => {
        setQuery(appendSelect(query, table.identifier));
        if (tables !== "switch") return;
        setSwitched("result");
        // 押したボタンは「結果」に替えると消えるので、足した文のある入力欄にフォーカスを移す
        requestAnimationFrame(() => {
          switchRef.current?.querySelector<HTMLElement>(".cm-content")?.focus();
        });
      }}
      onToggle={toggleTable}
      open={openTables}
      owner={database}
      read={read}
      version={runs + resets}
    />
  );

  if (tables === "switch") {
    return (
      <div className="contents" ref={switchRef}>
        <SqlSwitch
          onSelect={setSwitched}
          er={<ErDiagram owner={database} read={read} version={runs + resets} />}
          results={sqlConsole}
          selected={switched}
          tables={tableList}
        />
      </div>
    );
  }
  return (
    <div className="flex size-full min-h-0 min-w-0">
      <div
        className={`flex min-h-0 shrink-0 flex-col gap-2 border-r border-border p-2 ${isOpen ? "w-64" : ""}`}
      >
        <div className="self-start">
          <Button
            aria-expanded={isOpen}
            data-testid="playground-code-tables-toggle"
            onClick={() => setOpen((open) => !open)}
            size="XS"
            variant="secondary"
          >
            <span aria-hidden="true">{isOpen ? "▼" : "▶"}</span> テーブル
          </Button>
        </div>
        {isOpen && tableList}
      </div>
      <div className="min-h-0 min-w-0 flex-1">{sqlConsole}</div>
    </div>
  );
}
