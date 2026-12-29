import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { ER_ICON, TABLE_ICON } from "../../shared/layout/Icons";
import { useLayoutMode, useNarrowWidth } from "../../shared/layout/useLayoutMode";
import { useArticleCommand } from "../../shared/lib/useArticleCommand";
import { useShortcuts } from "../../shared/lib/useShortcuts";
import { useManualSave } from "../../shared/notices/useManualSave";
import { SaveButton } from "../../shared/page-header/SaveButton";
import { SaveStatus } from "../../shared/page-header/SaveStatus";
import { ShortcutsButton } from "../../shared/page-header/ShortcutsButton";
import { ShortcutsDialog } from "../../shared/page-header/ShortcutsDialog";
import type { EditorStates } from "../../shared/code-editor/editor-states";
import { ErDiagram } from "../../shared/sql/tables/ErDiagram";
import { StatusBarFrame } from "../../shared/notices/StatusBarFrame";
import { SqlConsole, type SqlConsoleHandle } from "../../shared/sql/SqlConsole";
import { TableList } from "../../shared/sql/tables/TableList";
import { appendSelect, useOpenTables } from "../../shared/sql/tables/tables";
import { SQL_STOPPED_HINT, SQL_TRANSIENT_STOPPED_HINT } from "../../shared/sql/input/sql-hint";
import { useDatabaseNotices } from "../../shared/sql/useDatabaseNotices";
import { saveStatusLabel } from "../../domain/project/labels";
import type { Sample } from "../../domain/samples/samples";
import { answerPrepareSwitch } from "../../infrastructure/article-link/article-link";
import { needsSwitchConfirm } from "../../domain/project/sample-switch";
import {
  SQL_ONLY_TRANSACTION_HINT,
  SQL_ONLY_TRANSIENT_TRANSACTION_HINT,
  SQL_SAVE_CANNOT_DETAIL,
  SQL_SAVE_FAILED_DETAIL,
} from "./messages.logic";
import { prepareSqlSwitch } from "./prepare-switch.adapter";
import { sqlOnlyNoticeKinds } from "./notice-kinds.logic";
import { progressLabel } from "./progress.logic";
import { SqlHeader } from "./SqlHeader.container";
import { useSqlOnlyNotices } from "./SqlOnlyNotices.container";
import { SqlPanels } from "./SqlPanels.view";
import { useSqlReset } from "./SqlResetControl.container";
import type { SqlSession } from "./session.adapter";
import { useSqlSessionState } from "./useSqlSessionState";
import styles from "./SqlOnlyView.module.css";

/**
 * Node の実行環境を起動しないときの、SQL のパネルだけの画面。PGlite は、開いたときに読み込み始め、読み込む間も実行のボタンを押せる。
 * 開いた直後は、SQL の入力欄にフォーカスを置かない。
 * 埋め込まないときは、ページのヘッダにプロジェクトの名前と「実行」を置き、「保存」、「初期の状態に戻す」、保存の状態のヘルプを「…」のメニューに入れる。
 * 「保存」は入力欄のタブの帯にも置き、保存の状態は状態の行に出す。
 * 埋め込むときはヘッダを出さないので、「SQL を実行」と「初期の状態に戻す」を SQL の実行の行に置く。
 * 通知の件数は、画面の下の状態の行に出す。
 * 広い配置では、左にテーブルの一覧、右の上に SQL の入力欄、下に「結果」と「ER 図」のタブを置き、画面の高さに収める。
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
  sample?: Sample | undefined;
  /**
   * DB を使う node のプロジェクトの DB を開くときに true にする。DB は IndexedDB に残るので、止まったときは開き直し、
   * 開いたままのトランザクションの案内の文を替える。
   */
  nodeDatabase: boolean;
}) {
  const runRef = useRef<HTMLButtonElement>(null);
  const consoleRef = useRef<SqlConsoleHandle>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const mode = useLayoutMode();
  const {
    query,
    resets,
    running,
    phase,
    saveFailed,
    shown,
    queryUnsaved,
    databaseWritten,
    inTransaction,
    databaseVersion,
  } = useSqlSessionState(session);
  const [pane, setPane] = useState("input");
  const [panel, setPanel] = useState<"result" | "er">("result");
  const [openTables, toggleTable] = useOpenTables();
  const [editorStates] = useState<EditorStates>(() => new Map());
  const pending = session.pendingReset;
  const pendingQuery = useSyncExternalStore(
    pending.sqlQuery.subscribe,
    pending.sqlQuery.getSnapshot,
  );
  const commits = useSyncExternalStore(pending.commits.subscribe, pending.commits.getSnapshot);
  const [seenResets, setSeenResets] = useState(resets);
  if (resets !== seenResets) {
    setSeenResets(resets);
    setPane("input");
  }
  const reset = useSqlReset({
    session,
    running,
    onReset: () => runRef.current?.focus(),
    // constraint: 狭い配置では、戻した SQL が見えるように、押した直後に「エディタ」に移す
    onPendingStart: () => setPane("input"),
  });

  const noticeKinds = sqlOnlyNoticeKinds({
    canSave: session.canSave,
    saveFailed,
    resetFailed: reset.failed,
  });
  const { save, done } = useManualSave(
    async (retry) => {
      const wasFailed = session.saveFailed.getSnapshot();
      const wasPending = pending.state.getSnapshot() !== "none";
      const result = await session.save();
      // constraint: 確定できずにやめた保存は、知らせない
      if (wasPending && result === "failed") return { result, reruns: false };
      // constraint: 保存の通知は出た時に 1 回だけ読み上げるので、出たままの失敗は、ここで知らせる
      const failure =
        result === "unavailable"
          ? { title: "保存できません", message: SQL_SAVE_CANNOT_DETAIL }
          : result === "failed" && wasFailed
            ? {
                title: "保存できませんでした",
                message: SQL_SAVE_FAILED_DETAIL,
                // constraint: 通知の id を渡すので、次の保存が通ると、通知と一緒にこの Toast も消える
                id: "save",
                ...(embedded && { action: { label: "保存", onAction: retry } }),
              }
            : undefined;
      return { result, reruns: false, failure };
    },
    [session.saveFailed],
  );
  const [keysOpen, setKeysOpen] = useState(false);
  const showKeys = () => setKeysOpen(true);
  useShortcuts({ save, help: showKeys });
  useArticleCommand("save", save);
  useArticleCommand("run", () => consoleRef.current?.run());
  useArticleCommand("prepare-switch", (command) => {
    if (command.type !== "prepare-switch") return;
    void answerPrepareSwitch(command.requestId, () => prepareSqlSwitch(session));
  });
  const savedAt = useSyncExternalStore(session.savedAt.subscribe, session.savedAt.getSnapshot);
  const compact = useNarrowWidth();
  useSqlOnlyNotices(noticeKinds, save, { toastAction: embedded });
  const database = useSyncExternalStore(session.status.subscribe, session.status.getSnapshot);
  const stoppedHint = nodeDatabase ? SQL_STOPPED_HINT : SQL_TRANSIENT_STOPPED_HINT;
  useDatabaseNotices({
    database,
    stoppedHint,
    transactionHint: inTransaction
      ? nodeDatabase
        ? SQL_ONLY_TRANSACTION_HINT
        : SQL_ONLY_TRANSIENT_TRANSACTION_HINT
      : undefined,
  });

  useEffect(() => {
    void session.load();
  }, [session]);

  const narrow = mode !== "wide";
  // constraint: 記事の枠には「保存」と保存の状態を置かない。保存の通知がある間は、状態を通知に任せる
  const saveStatus = !embedded &&
    !noticeKinds.includes("save-failed") &&
    !noticeKinds.includes("cannot-save") && (
      <SaveStatus
        label={saveStatusLabel({
          canSave: session.canSave,
          installing: false,
          overLimit: false,
          saveFailed,
          pending: queryUnsaved,
          savedAt,
          compact,
        })}
        pending={queryUnsaved}
      />
    );

  const tableList = (
    <TableList
      heading={!narrow}
      onPick={(table) => {
        session.setQuery(
          appendSelect(
            pending.sqlQuery.getSnapshot() ?? session.query.getSnapshot(),
            table.identifier,
          ),
        );
        if (!narrow) return;
        setPane("input");
        // constraint: 押したボタンは「エディタ」に替えると隠れるので、足した文のある入力欄にフォーカスを移す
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
      actions={
        embedded && reset.visible && <div className={styles["resetAction"]}>{reset.button}</div>
      }
      footer={
        <StatusBarFrame embedded={embedded} mark={{ "data-element": "ステータスバー" }}>
          {saveStatus}
        </StatusBarFrame>
      }
      inputActions={
        !embedded && (
          <SaveButton done={done} failed={saveFailed} onSave={save} pending={queryUnsaved} />
        )
      }
      editorStates={editorStates}
      embedded={embedded}
      shown={{ value: shown }}
      onChange={session.setQuery}
      onRun={(sql) => {
        setPanel("result");
        return session.execute(sql);
      }}
      renderWideResults={(parts) => (
        <SqlPanels {...parts} er={erDiagram} onSelect={setPanel} selected={panel} />
      )}
      panes={{
        selected: pane,
        onSelect: setPane,
        extra: [
          {
            id: "tables",
            label: "テーブル",
            icon: TABLE_ICON,
            content: pane === "tables" && <div className={styles["tablesPane"]}>{tableList}</div>,
          },
          { id: "er", label: "ER 図", icon: ER_ICON, content: pane === "er" && erDiagram },
        ],
      }}
      progress={progressLabel(phase, running)}
      resets={resets + commits}
      pending={pendingQuery !== undefined}
      running={running}
      handleRef={consoleRef}
      runButton={embedded}
      runButtonRef={runRef}
      fileName={session.fileName}
      status={session.status}
      stoppedHint={stoppedHint}
      value={pendingQuery ?? query}
    />
  );

  return (
    <div
      className={mode === "wide" ? styles["wide"] : styles["contents"]}
      data-notice-return="tabs"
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
              beforeSwitch: () =>
                pending.state.getSnapshot() === "none"
                  ? undefined
                  : pending.commit({ leaving: true }),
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
          reset={reset.visible && reset.menuItem}
          onRun={() => consoleRef.current?.run()}
          running={running}
          runButtonRef={runRef}
          onShowKeys={showKeys}
          onSave={save}
          title={title}
        />
      )}
      {narrow ? (
        sqlConsole
      ) : (
        <div className={styles["layout"]}>
          <aside className={styles["aside"]}>{tableList}</aside>
          <div className={styles["main"]}>{sqlConsole}</div>
        </div>
      )}
      {!narrow && (
        <div className={styles["statusBar"]}>
          <StatusBarFrame embedded={embedded} mark={{ "data-element": "ステータスバー" }}>
            {saveStatus}
            <ShortcutsButton onClick={showKeys} />
          </StatusBarFrame>
        </div>
      )}
      {reset.dialog}
      <ShortcutsDialog isOpen={keysOpen} onClose={() => setKeysOpen(false)} screen="sql" />
    </div>
  );
}
