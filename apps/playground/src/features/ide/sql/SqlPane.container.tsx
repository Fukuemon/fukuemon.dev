import { type SqlResponse, readSchema } from "@fukuemon/sql-runtime";
import type { WorkerSqlDatabase } from "@fukuemon/sql-runtime/worker";
import { Button, EditorFrame } from "@fukuemon/ui";
import { useCallback, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";

import { ErDiagram } from "../../../shared/sql/tables/ErDiagram";
import { isDatabaseUnavailable } from "../../../shared/sql/database-access.logic";
import { SqlConsole } from "../../../shared/sql/SqlConsole";
import { progressLabel } from "../../../shared/sql/progress.logic";
import { SqlSwitch } from "../../../shared/sql/SqlSwitch.view";
import { TableList } from "../../../shared/sql/tables/TableList";
import { appendSelect, useOpenTables } from "../../../shared/sql/tables/tables";
import {
  useCurrentSqlResets,
  useDatabase,
  usePendingResetState,
  usePendingResetStore,
  useReplacingRuntime,
  useRuntime,
  useSelection,
  useSettlePendingReset,
  useSqlEditorHistory,
  useSqlQuery,
} from "../state/useRuntimeContext";
import { SQL_STOPPED_HINT } from "../../../shared/sql/input/sql-hint";
import { useStore } from "../../../shared/store/useStore";
import { takeoverOf } from "../../../shared/sql/takeover.adapter";
import { useFocusInputAfterTakeover, useTakeoverState } from "../../../shared/sql/useTakeover";
import { useResettingNotice } from "../../../shared/notices/useResettingNotice";
import { bootFailureMessage } from "../session/messages.logic";
import styles from "./SqlPane.module.css";

/** 読み込みを待つ間の、SQL のペイン。 */
export const sqlFallback = (
  <EditorFrame files={[]} onSelect={() => undefined} state={{ kind: "pending" }} title="SQL">
    {() => null}
  </EditorFrame>
);

/**
 * DB を使うプロジェクトの、SQL のペイン。Node のコードと同じ DB（ページの Web Worker の PGlite）に SQL を送る。
 * 実行環境を起動できなかったときは、理由だけを出す。
 */
export function SqlPane({ tables }: { tables: "toggle" | "switch" }) {
  const { reason } = useRuntime({ keepsInput: true });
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
 * 広い配置では、左端の「テーブルの一覧の開閉」でテーブルの一覧を開く。初めは畳み、開閉の状態は保存しない。
 * 狭い配置では、「SQL の切り替え」で結果、テーブルの一覧、ER 図を切り替える。
 * テーブルの一覧と ER 図は、出している間だけ DB から読み、SQL を実行するか初期の状態に戻すたびに読み直す。
 */
function SqlPaneConsole({
  database,
  tables,
}: {
  database: WorkerSqlDatabase;
  tables: "toggle" | "switch";
}) {
  const [query, setQuery] = useSqlQuery();
  const [running, startRunning] = useTransition();
  const { editorStates, resets, onSqlRun } = useSqlEditorHistory();
  const [runs, setRuns] = useState(0);
  const [isOpen, setOpen] = useState(false);
  const { selection, dispatch } = useSelection();
  const switched = selection.switched ?? "result";
  const [openTables, toggleTable] = useOpenTables();
  const switchRef = useRef<HTMLDivElement>(null);
  const [tabsHidden, setTabsHidden] = useState(false);
  const tabBand = useMemo(() => ({ root: switchRef, onHidden: setTabsHidden }), []);
  const phase = useSyncExternalStore(
    database.phase.subscribe,
    database.phase.getSnapshot,
    database.phase.getSnapshot,
  );
  const inUse = isDatabaseUnavailable(useStore(database.status));
  const takeover = takeoverOf(database);
  const takeoverState = useTakeoverState(takeover);
  const toggleRootRef = useRef<HTMLDivElement>(null);
  useFocusInputAfterTakeover(takeoverState, tables === "switch" ? switchRef : toggleRootRef);
  const read = useCallback(() => readSchema(database), [database]);
  const replacing = useReplacingRuntime();
  const pending = usePendingResetState();
  const settle = useSettlePendingReset();
  const notifyResetting = useResettingNotice(usePendingResetStore());
  const currentResets = useCurrentSqlResets();

  const run = (sql: string) =>
    new Promise<SqlResponse | undefined>((resolve) => {
      notifyResetting();
      startRunning(async () => {
        const wasPending = pending.active;
        // constraint: 確定より先に実行すると、消える DB に実行する
        if (!(await settle())) {
          resolve(undefined);
          return;
        }
        const response = await database.run(sql);
        onSqlRun?.(wasPending ? currentResets() : resets, response);
        setRuns((count) => count + 1);
        resolve(response);
      });
    });

  const sqlConsole = (
    <SqlConsole
      dense
      fitLowPane={tables === "toggle"}
      tabBand={tables === "switch" ? tabBand : undefined}
      editorStates={editorStates}
      resets={resets}
      pending={pending.active}
      commits={pending.commits}
      onChange={setQuery}
      runVariant="secondary"
      onRun={run}
      progress={progressLabel(phase, running)}
      running={running}
      status={database.status}
      takeover={takeover}
      stoppedHint={SQL_STOPPED_HINT}
      value={query}
    />
  );
  const tableList = (
    <TableList
      inUse={inUse}
      onPick={(table) => {
        setQuery(appendSelect(query, table.identifier));
        if (tables !== "switch") return;
        dispatch({ type: "select-switch", item: "result" });
        // 押したボタンは「結果」に替えると消えるので、足した文のある入力欄にフォーカスを移す
        requestAnimationFrame(() => {
          switchRef.current?.querySelector<HTMLElement>(".cm-content")?.focus();
        });
      }}
      onToggle={toggleTable}
      open={openTables}
      owner={database}
      paused={replacing}
      read={read}
      version={runs + resets}
    />
  );

  if (tables === "switch") {
    return (
      <div className={styles["contents"]} ref={switchRef}>
        <SqlSwitch
          onSelect={(item) => dispatch({ type: "select-switch", item })}
          er={
            <ErDiagram
              inUse={inUse}
              paused={replacing}
              owner={database}
              read={read}
              version={runs + resets}
            />
          }
          results={sqlConsole}
          selected={switched}
          tabsHidden={tabsHidden}
          tables={tableList}
        />
      </div>
    );
  }
  return (
    <div className={styles["toggleRoot"]} ref={toggleRootRef}>
      <div className={isOpen ? `${styles["side"]} ${styles["sideOpen"]}` : styles["side"]}>
        <div className={styles["toggle"]}>
          <Button
            aria-expanded={isOpen}
            data-element="テーブルの一覧の開閉ボタン"
            data-kind="操作"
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
      <div className={styles["main"]}>{sqlConsole}</div>
    </div>
  );
}
