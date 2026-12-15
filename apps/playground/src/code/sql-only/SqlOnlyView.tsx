import { type ActionMenuItem, Button, HelpButton, Notice, Tabs } from "@fukuemon/ui";
import { Activity, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { ER_ICON, TABLE_ICON } from "../../layout/icons";
import { useLayoutMode } from "../../layout/useLayoutMode";
import type { EditorStates } from "../../code-editor/editor-states";
import { ErDiagram } from "../../sql-console/ErDiagram";
import { SqlConsole } from "../../sql-console/SqlConsole";
import { TableList } from "../../sql-console/TableList";
import { appendSelect, useOpenTables } from "../../sql-console/tables";
import {
  SQL_ONLY_TRANSACTION_HINT,
  SQL_SAVE_HELP_LINES,
  SQL_STOPPED_HINT,
  saveStatusLabel,
} from "../messages";
import { BAND_CLASS, ListBackLink, MenuWithHelp, SaveHelpLines, listMenuItem } from "../Toolbar";
import type { Sample } from "../../project/samples";
import { SampleMenu } from "../SampleMenu";
import { needsSwitchConfirm } from "../sample-switch";
import { progressLabel } from "./progress";
import { useSqlReset } from "./SqlResetControl";
import type { SqlSession } from "./session";

/**
 * Node の実行環境を起動しないときの、SQL のパネルだけの画面。PGlite は、開いたときに読み込み始め、読み込む間も実行のボタンを押せる。
 * 開いた直後は、SQL の入力欄にフォーカスを置く。
 * 埋め込まないときは、ページのヘッダにプロジェクトの名前、「初期の状態に戻す」、保存の状態を置き、狭い配置では「初期の状態に戻す」と保存の状態のヘルプを「…」のメニューに入れる。
 * 埋め込むときはヘッダを出さないので、「初期の状態に戻す」を SQL の実行の行に置き、保存できないことを SQL の入力欄の上の知らせで出す。
 */
export function SqlOnlyView({
  session,
  embedded,
  title,
  projectName,
  sample,
  nodeDatabase,
}: {
  session: SqlSession;
  embedded: boolean;
  title?: ReactNode;
  projectName: string;
  /** 開いたサンプル。あるときは、ヘッダの名前をサンプルを切り替えるメニューにする。 */
  sample?: Sample;
  /**
   * DB を使う node のプロジェクトの DB を開くときに true にする。DB は IndexedDB に残るので、止まったときは開き直し、
   * 開いたままのトランザクションの案内を出す。
   */
  nodeDatabase: boolean;
}) {
  const runRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const mode = useLayoutMode();
  const query = useSyncExternalStore(session.query.subscribe, session.query.getSnapshot);
  const resets = useSyncExternalStore(session.resets.subscribe, session.resets.getSnapshot);
  const running = useSyncExternalStore(session.running.subscribe, session.running.getSnapshot);
  const phase = useSyncExternalStore(session.phase.subscribe, session.phase.getSnapshot);
  const saveFailed = useSyncExternalStore(
    session.saveFailed.subscribe,
    session.saveFailed.getSnapshot,
  );
  const shown = useSyncExternalStore(session.shown.subscribe, session.shown.getSnapshot);
  const queryUnsaved = useSyncExternalStore(
    session.queryUnsaved.subscribe,
    session.queryUnsaved.getSnapshot,
  );
  const databaseWritten = useSyncExternalStore(
    session.databaseWritten.subscribe,
    session.databaseWritten.getSnapshot,
  );
  const inTransaction = useSyncExternalStore(
    session.inTransaction.subscribe,
    session.inTransaction.getSnapshot,
  );
  const databaseVersion = useSyncExternalStore(
    session.databaseVersion.subscribe,
    session.databaseVersion.getSnapshot,
  );
  const [pane, setPane] = useState("input");
  const [panel, setPanel] = useState<"sql" | "er">("sql");
  const [openTables, toggleTable] = useOpenTables();
  const [editorStates] = useState<EditorStates>(() => new Map());
  const [resetFailed, setResetFailed] = useState(false);
  const [seenResets, setSeenResets] = useState(resets);
  if (resets !== seenResets) {
    setSeenResets(resets);
    setPane("input");
  }
  const reset = useSqlReset({
    session,
    onReset: () => runRef.current?.focus(),
    onResult: setResetFailed,
  });

  useEffect(() => {
    void session.load();
  }, [session]);

  // constraint: CodeMirror は描いた後に contenteditable を作るので、描画の後のフレームで探す
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      rootRef.current?.querySelector<HTMLElement>(".cm-content")?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const narrow = mode !== "wide";
  const resetButton = (focusAfterReset: boolean) => (
    <Button
      data-testid="playground-code-reset"
      disabled={running}
      onClick={() => reset.open(focusAfterReset)}
      size="XS"
      variant="secondary"
    >
      初期の状態に戻す
    </Button>
  );

  const tableList = (
    <TableList
      heading={!narrow}
      onPick={(table) => {
        session.setQuery(appendSelect(session.query.getSnapshot(), table.identifier));
        if (!narrow) return;
        setPane("input");
        // 押したボタンは「入力」に替えると隠れるので、足した文のある入力欄にフォーカスを移す
        requestAnimationFrame(() => {
          rootRef.current?.querySelector<HTMLElement>(".cm-content")?.focus();
        });
      }}
      onToggle={toggleTable}
      open={openTables}
      owner={session}
      read={session.readSchema}
      version={databaseVersion}
    />
  );

  const erDiagram = (
    <ErDiagram owner={session} read={session.readSchema} version={databaseVersion} />
  );

  // constraint: PaneTabs は選んでいないタブも描いたまま隠すので、テーブルの一覧と ER 図は選んだときだけ渡し、出している間だけ DB から読む
  const sqlConsole = (
    <SqlConsole
      actions={embedded && reset.visible && <div className="ml-auto">{resetButton(true)}</div>}
      editorStates={editorStates}
      embedded={embedded}
      shown={{ value: shown }}
      onChange={session.setQuery}
      onRun={session.execute}
      panes={{
        selected: pane,
        onSelect: setPane,
        extra: [
          {
            id: "tables",
            label: "テーブル",
            icon: TABLE_ICON,
            content: pane === "tables" && (
              <div className="flex min-h-0 flex-1 flex-col bg-surface-pane p-3">{tableList}</div>
            ),
          },
          { id: "er", label: "ER 図", icon: ER_ICON, content: pane === "er" && erDiagram },
        ],
      }}
      progress={progressLabel(phase, running)}
      resets={resets}
      running={running}
      runButtonRef={runRef}
      fileName={session.fileName}
      status={session.status}
      stoppedHint={
        nodeDatabase ? SQL_STOPPED_HINT : "次に実行すると、DB を初期の状態から作り直します。"
      }
      {...(nodeDatabase && { transactionHint: SQL_ONLY_TRANSACTION_HINT })}
      value={query}
    />
  );

  return (
    <div
      className={mode === "wide" ? "flex w-full min-w-0 flex-col gap-4" : "contents"}
      ref={rootRef}
    >
      {embedded ? (
        title
      ) : (
        <SqlHeader
          narrow={narrow}
          projectName={projectName}
          sampleMenu={
            sample && {
              sample,
              needsConfirm: needsSwitchConfirm({
                overLimit: false,
                saveFailed,
                savePending: queryUnsaved,
                databaseWritten,
                running,
                inTransaction,
              }),
            }
          }
          reset={
            reset.visible && {
              button: resetButton(true),
              menuItem: {
                id: "reset",
                label: "初期の状態に戻す",
                onSelect: () => reset.open(true),
                isDanger: true,
                isDisabled: running,
                testId: "playground-code-menu-reset",
              },
            }
          }
          saveLabel={saveStatusLabel({
            canSave: session.canSave,
            installing: false,
            overLimit: false,
            saveFailed,
          })}
          title={title}
        />
      )}
      {embedded && session.canSave && saveFailed && (
        <Notice isAlert title="SQL を保存できませんでした" tone="warning">
          ブラウザの保存の容量が足りないか、保存できない状態です。次に SQL
          を変えたときに、もう一度保存します。
        </Notice>
      )}
      {embedded && !session.canSave && (
        <Notice title="SQL を保存できません" tone="warning">
          このブラウザでは IndexedDB を使えないので、ページを閉じると変えた SQL が消えます。
        </Notice>
      )}
      {resetFailed && (
        <Notice isAlert title="初期の状態に戻せませんでした" tone="danger">
          DB か保存した SQL を消せませんでした。もう一度「初期の状態に戻す」を押してください。
        </Notice>
      )}
      {narrow ? (
        sqlConsole
      ) : (
        <div className="flex min-w-0 items-start gap-4">
          <aside className="sticky top-4 flex max-h-[calc(100dvh-2rem)] w-64 shrink-0 flex-col bg-surface-pane p-2">
            {tableList}
          </aside>
          <div className="min-w-0 flex-1">
            <SqlPanels er={erDiagram} onSelect={setPanel} selected={panel} sql={sqlConsole} />
          </div>
        </div>
      )}
      {reset.dialog}
    </div>
  );
}

/**
 * 埋め込まない SQL だけの画面のページのヘッダ。広い配置では、題、プロジェクトの名前、「初期の状態に戻す」、保存の状態、保存の状態のヘルプを並べる。
 * 狭い配置では 1 段に収め、「初期の状態に戻す」と保存の状態のヘルプを「…」のメニューに入れる。
 * 左右の余白は band.header の px-3 でなく 6px にする。ページの p-1.5 と重なって画面の端から 18px になるのを避け、12px にそろえるためである（apps/playground/adr/flush-panes.md）。
 */
function SqlHeader({
  title,
  projectName,
  sampleMenu,
  saveLabel,
  reset,
  narrow,
}: {
  title?: ReactNode;
  projectName: string;
  sampleMenu: undefined | { sample: Sample; needsConfirm: boolean };
  saveLabel: string;
  reset: false | { button: ReactNode; menuItem: ActionMenuItem };
  narrow: boolean;
}) {
  const band = BAND_CLASS.narrow;
  return (
    <header
      className={
        narrow
          ? "flex min-h-11 items-center gap-2 px-1.5"
          : "flex min-h-11 flex-wrap items-center gap-x-3 gap-y-2 px-1.5"
      }
    >
      {!narrow && <ListBackLink />}
      {title}
      {sampleMenu ? (
        <SampleMenu
          needsConfirm={sampleMenu.needsConfirm}
          projectName={projectName}
          sample={sampleMenu.sample}
        />
      ) : (
        <span
          className={narrow ? band.name : "min-w-0 truncate text-body-compact text-text-secondary"}
        >
          {projectName}
        </span>
      )}
      {!narrow && reset && reset.button}
      <div className={narrow ? band.actions : BAND_CLASS.wide.actions}>
        <output
          className="text-body-compact whitespace-nowrap text-text-secondary"
          data-testid="playground-code-save-status"
        >
          {saveLabel}
        </output>
        {narrow ? (
          <MenuWithHelp
            hasHelp
            helpLines={SQL_SAVE_HELP_LINES}
            items={reset ? [listMenuItem, reset.menuItem] : [listMenuItem]}
          />
        ) : (
          <HelpButton
            density="compact"
            label="保存の状態について"
            testIds={{ button: "playground-code-help", panel: "playground-code-help-text" }}
          >
            <SaveHelpLines lines={SQL_SAVE_HELP_LINES} />
          </HelpButton>
        )}
      </div>
    </header>
  );
}

/**
 * 広い配置の SQL だけの画面の、SQL と ER 図を切り替えるタブ。
 * SQL は Activity で隠して残し、ER 図から戻っても入力欄と結果の表を消さない。ER 図は、出している間だけ描いて DB から読む。
 */
function SqlPanels({
  selected,
  onSelect,
  sql,
  er,
}: {
  selected: "sql" | "er";
  onSelect: (panel: "sql" | "er") => void;
  sql: ReactNode;
  er: ReactNode;
}) {
  // constraint: Tabs は選んだタブの中身だけを描くので、どのタブにも同じ中身を渡し、中で Activity で切り替える
  const content = (
    <div className="flex min-w-0 flex-col pt-4">
      <Activity mode={selected === "sql" ? "visible" : "hidden"}>{sql}</Activity>
      {selected === "er" && er}
    </div>
  );
  return (
    <div data-testid="playground-code-panel-tabs">
      <Tabs
        band="subtle"
        density="compact"
        items={[
          { id: "sql", label: "SQL", content },
          { id: "er", label: "ER 図", content },
        ]}
        label="SQL、ER 図"
        onSelect={(id) => onSelect(id === "er" ? "er" : "sql")}
        panel="flush"
        selectedId={selected}
      />
    </div>
  );
}
