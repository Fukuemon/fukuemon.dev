import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { KeyBar } from "../../shared/key-bar/KeyBar";
import { useKeyBarShown } from "../../shared/key-bar/key-bar-store";
import { ER_ICON, TABLE_ICON } from "../../shared/layout/Icons";
import { useShortcuts } from "../../shared/lib/useShortcuts";
import { useManualSave } from "../../shared/notices/useManualSave";
import { useResettingNotice } from "../../shared/notices/useResettingNotice";
import { OtherTabDialog } from "../../shared/notices/OtherTabDialog";
import {
  OTHER_TAB_CHOOSE_LABEL,
  OTHER_TAB_NOTICE_MESSAGE,
  OTHER_TAB_NOTICE_TITLE,
} from "../../shared/lib/other-tab";
import { SaveButton } from "../../shared/page-header/SaveButton";
import { RUN_LABEL } from "../../shared/page-header/RunButton";
import { SaveStatus } from "../../shared/page-header/SaveStatus";
import { ShortcutsButton } from "../../shared/page-header/ShortcutsButton";
import { ShortcutsDialog } from "../../shared/page-header/ShortcutsDialog";
import {
  CarriedSqlFocusContext,
  createCarriedFocus,
  EmbeddedEditorContext,
} from "../../shared/code-editor/carried-focus";
import type { EditorStates } from "../../shared/code-editor/editor-states";
import { ErDiagram } from "../../shared/sql/tables/ErDiagram";
import { FloatingNoticeButton } from "../../shared/notices/FloatingNoticeButton";
import { StatusBarFrame } from "../../shared/notices/StatusBarFrame";
import { isDatabaseUnavailable } from "../../shared/sql/database-access.logic";
import { SqlConsole, type SqlConsoleHandle } from "../../shared/sql/SqlConsole";
import { TableList } from "../../shared/sql/tables/TableList";
import { appendSelect, useOpenTables } from "../../shared/sql/tables/tables";
import { SQL_STOPPED_HINT, SQL_TRANSIENT_STOPPED_HINT } from "../../shared/sql/input/sql-hint";
import { useDatabaseNotices } from "../../shared/sql/useDatabaseNotices";
import { saveStatusLabel } from "../../domain/project/labels";
import type { Sample } from "../../domain/samples/samples";
import { needsSwitchConfirm } from "../../domain/project/sample-switch";
import {
  SQL_ONLY_TRANSACTION_HINT,
  SQL_ONLY_TRANSIENT_TRANSACTION_HINT,
  SQL_SAVE_CANNOT_DETAIL,
  SQL_SAVE_FAILED_DETAIL,
} from "./messages.logic";
import { prepareSqlSwitch } from "./prepare-switch.adapter";
import { sqlOnlyNoticeKinds } from "./notice-kinds.logic";
import { progressLabel } from "../../shared/sql/progress.logic";
import { SqlHeader } from "./SqlHeader.container";
import { useSqlOnlyNotices } from "./SqlOnlyNotices.container";
import { SqlPanels } from "./SqlPanels.view";
import { useSqlReset } from "./SqlResetControl.container";
import { SqlArticleHeader } from "./SqlArticleHeader.container";
import { SQL_ARTICLE_PANES, sqlArticleState } from "./article-report.logic";
import {
  answerPrepareSwitch,
  articleLink,
} from "../../infrastructure/article-link/article-connection";
import { useArticleFrame } from "../../infrastructure/article-link/useArticleFrame";
import { useArticleFrameFocus } from "../../infrastructure/article-link/useArticleFrameFocus";
import { useArticleCommand } from "../../infrastructure/article-link/useArticleCommand";
import { usePaneRequest } from "../../shared/layout/usePaneRequest";
import { SqlSwitch, type SqlSwitchItem } from "../../shared/sql/SqlSwitch.view";
import { useStore } from "../../shared/store/useStore";
import { takeoverOf } from "../../shared/sql/takeover.adapter";
import { useFocusInputAfterTakeover, useTakeoverState } from "../../shared/sql/useTakeover";
import { useArticleReport } from "../../infrastructure/article-link/useArticleReport";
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
 * 記事と接続した枠は、記事がペインを切り替えず、高さが 500px 以上のとき、幅にかかわらず、上に入力欄、下に「結果」「テーブル」「ER 図」のタブを置く。
 * projectId は、記事の枠で開いた教材の ID で、あるときだけ記事と接続する。記事のバーがペインを切り替える間は、タブの帯と実行の行のボタンを出さず、教材の名前と「…」の帯を置き、結果の面でテーブルと ER 図を切り替える。
 */
export function SqlOnlyView({
  session,
  embedded,
  title,
  projectName,
  sample,
  nodeDatabase,
  projectId,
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
  projectId?: string | undefined;
}) {
  const runRef = useRef<HTMLButtonElement>(null);
  const consoleRef = useRef<SqlConsoleHandle>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const { mode, narrowWidth, connected, controlled, actionsInFrame, stacked, statusRow, layout } =
    useArticleFrame(projectId);
  const narrow = controlled || (!stacked && mode !== "wide");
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
  const [onInput, setOnInput] = useState(true);
  // constraint: 結果、テーブル、ER 図の選択は、枠のタブ、下のタブ、SQL の切り替えで同じ値を出す
  const [item, setItem] = useState<SqlSwitchItem>("result");
  const pane = onInput ? "input" : item;
  const setPane = (id: string) => {
    setOnInput(id === "input");
    if (id === "result" || id === "tables" || id === "er") setItem(id);
  };
  const selectItem = (next: SqlSwitchItem) => {
    setItem(next);
    setOnInput(false);
  };
  const [panel, setPanel] = useState<"result" | "er">("result");
  const [openTables, toggleTable] = useOpenTables();
  const takeover = takeoverOf(session);
  const takeoverState = useTakeoverState(takeover);
  const takes = takeoverState.count;
  const [seenTakes, setSeenTakes] = useState(takes);
  useFocusInputAfterTakeover(takeoverState, rootRef);
  const [editorStates] = useState<EditorStates>(() => new Map());
  // constraint: 配置が替わると SQL の入力欄が作り直されるので、フォーカスの引き継ぎはここで持つ
  const [carriedFocus] = useState(createCarriedFocus);
  const executed = useStore(session.executed);
  const { focusPane } = usePaneRequest(
    articleLink,
    (requested) => {
      if (requested !== "editor" && requested !== "preview") return undefined;
      setOnInput(requested === "editor");
      return requested === "editor" ? "input" : "result";
    },
    projectId !== undefined,
    rootRef,
  );
  useArticleFrameFocus(projectId, () => focusPane(onInput ? "input" : "result"), {
    layout,
    narrow,
    onEditor: onInput,
  });
  const conflicted = useStore(session.conflicted);
  useArticleReport(
    projectId === undefined
      ? undefined
      : {
          project: projectId,
          panes: SQL_ARTICLE_PANES,
          state: sqlArticleState({
            pane,
            ran: executed,
            running,
            canSave: session.canSave,
            saveFailed,
            conflicted,
            queryUnsaved,
          }),
        },
  );
  const pending = session.pendingReset;
  const pendingQuery = useSyncExternalStore(
    pending.sqlQuery.subscribe,
    pending.sqlQuery.getSnapshot,
  );
  const commits = useSyncExternalStore(pending.commits.subscribe, pending.commits.getSnapshot);
  const notifyResetting = useResettingNotice(pending.state);
  const [seenResets, setSeenResets] = useState(resets);
  if (resets !== seenResets) {
    setSeenResets(resets);
    setPane("input");
  }
  // constraint: 狭い配置では、入力欄へフォーカスを移せるように「エディタ」に移す
  if (takes !== seenTakes) {
    setSeenTakes(takes);
    setPane("input");
  }
  const reset = useSqlReset({
    session,
    running,
    onReset: () => runRef.current?.focus(),
    // constraint: 狭い配置では、戻した SQL が見えるように、押した直後に「エディタ」に移す
    onPendingStart: () => setPane("input"),
  });

  const [choosing, setChoosing] = useState(false);
  const choose = () => setChoosing(true);
  const noticeKinds = sqlOnlyNoticeKinds({
    canSave: session.canSave,
    conflicted,
    saveFailed,
    resetFailure: reset.failure,
  });
  const { save, done } = useManualSave(
    async (retry) => {
      notifyResetting();
      const wasFailed = session.saveFailed.getSnapshot();
      const wasPending = pending.state.getSnapshot() !== "none";
      const result = await session.save();
      // constraint: 確定できずにやめた保存は、知らせない
      if (wasPending && result === "failed") return { result, reruns: false };
      // constraint: 保存の通知は出た時に 1 回だけ読み上げるので、出たままの失敗は、ここで知らせる
      const failure =
        result === "conflict"
          ? {
              title: OTHER_TAB_NOTICE_TITLE,
              message: OTHER_TAB_NOTICE_MESSAGE,
              id: "other-tab",
              action: { label: OTHER_TAB_CHOOSE_LABEL, onAction: choose },
            }
          : result === "unavailable"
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
  const compact = narrowWidth && !stacked;
  const keyBarShown = useKeyBarShown();
  const statusLabel = saveStatusLabel({
    canSave: session.canSave,
    installing: false,
    overLimit: false,
    saveFailed,
    conflicted,
    pending: queryUnsaved,
    savedAt,
    compact,
  });
  useSqlOnlyNotices(noticeKinds, save, { toastAction: embedded, onChoose: choose });
  const database = useSyncExternalStore(session.status.subscribe, session.status.getSnapshot);
  const stoppedHint = nodeDatabase ? SQL_STOPPED_HINT : SQL_TRANSIENT_STOPPED_HINT;
  useDatabaseNotices({
    database,
    takeover,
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

  const hasRunRow = embedded && !controlled;
  // constraint: 記事の枠の「保存」と保存の状態は、記事と接続した枠にだけ置く。保存の通知がある間は、状態を通知に任せる
  const saveStatus = (!embedded || connected) &&
    !noticeKinds.includes("save-failed") &&
    !noticeKinds.includes("other-tab") &&
    !noticeKinds.includes("cannot-save") && (
      <SaveStatus label={statusLabel} pending={queryUnsaved} />
    );

  const saveButton = {
    done,
    failed: saveFailed || conflicted,
    onSave: save,
    pending: queryUnsaved,
    status: statusLabel,
  };

  const tableList = (
    <TableList
      inUse={isDatabaseUnavailable(database)}
      heading={!narrow && !stacked}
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
    <ErDiagram
      inUse={isDatabaseUnavailable(database)}
      owner={session}
      read={session.readSchema}
      version={databaseVersion}
    />
  );

  // constraint: PaneTabs は選んでいないタブも描いたまま隠すので、テーブルの一覧と ER 図は選んだときだけ渡し、出している間だけ DB から読む
  const sqlConsole = (
    <EmbeddedEditorContext value={embedded}>
      <CarriedSqlFocusContext value={carriedFocus}>
        <SqlConsole
          actions={
            embedded &&
            !controlled &&
            reset.visible && <div className={styles["resetAction"]}>{reset.button}</div>
          }
          footer={
            statusRow ? (
              <StatusBarFrame embedded={embedded} mark={{ "data-element": "ステータスバー" }}>
                {saveStatus}
              </StatusBarFrame>
            ) : (
              <FloatingNoticeButton />
            )
          }
          inputActions={
            !keyBarShown &&
            (!embedded || (connected && (!controlled || actionsInFrame))) && (
              <SaveButton {...saveButton} />
            )
          }
          editorStates={editorStates}
          embedded={embedded}
          shown={{ value: shown }}
          onChange={session.setQuery}
          onRun={(sql) => {
            notifyResetting();
            setPanel("result");
            setItem("result");
            return session.execute(sql);
          }}
          renderWideResults={(parts) =>
            stacked ? (
              <SqlSwitch
                bottom
                selected={item}
                onSelect={selectItem}
                results={parts.results}
                tables={tableList}
                er={erDiagram}
              />
            ) : (
              <SqlPanels {...parts} er={erDiagram} onSelect={setPanel} selected={panel} />
            )
          }
          controlled={controlled}
          stacked={stacked}
          // constraint: 記事がペインを切り替える間は、結果の面の中で「テーブル」と「ER 図」に切り替わるので、見出しの帯の文だけを隠す
          summaryHidden={controlled && item !== "result"}
          {...(controlled && {
            renderNarrowResults: (results) => (
              <SqlSwitch
                selected={item}
                onSelect={selectItem}
                results={results}
                tables={tableList}
                er={erDiagram}
              />
            ),
          })}
          panes={{
            // constraint: 記事がペインを切り替える間は、結果の面を 1 つのタブとして扱い、面の中の選択を変えない
            selected: controlled && !onInput ? "result" : pane,
            onSelect: controlled ? (id) => setOnInput(id === "input") : setPane,
            extra: controlled
              ? []
              : [
                  {
                    id: "tables",
                    label: "テーブル",
                    icon: TABLE_ICON,
                    content: pane === "tables" && (
                      <div className={styles["tablesPane"]}>{tableList}</div>
                    ),
                  },
                  { id: "er", label: "ER 図", icon: ER_ICON, content: pane === "er" && erDiagram },
                ],
          }}
          progress={progressLabel(phase, running)}
          resets={resets + commits}
          pending={pendingQuery !== undefined}
          commits={commits}
          running={running}
          handleRef={consoleRef}
          runButton={hasRunRow}
          // constraint: 実行の行が無い画面で押すボタンは、ヘッダ、記事の帯、記事のバーの「実行」である
          {...(!hasRunRow && { runLabel: RUN_LABEL })}
          runButtonRef={runRef}
          fileName={session.fileName}
          status={session.status}
          takeover={takeover}
          stoppedHint={stoppedHint}
          value={pendingQuery ?? query}
        />
      </CarriedSqlFocusContext>
    </EmbeddedEditorContext>
  );

  return (
    <div
      className={narrow ? styles["contents"] : styles["wide"]}
      data-narrow-layout={narrow || undefined}
      data-notice-return="tabs"
      ref={rootRef}
    >
      {controlled ? (
        <SqlArticleHeader
          projectName={projectName}
          reset={reset.visible && reset.menuItem}
          onShowKeys={showKeys}
          showRun={actionsInFrame}
          onRun={() => consoleRef.current?.run()}
          running={running}
          runButtonRef={runRef}
        />
      ) : embedded ? (
        title
      ) : (
        <SqlHeader
          narrow={narrow}
          projectName={projectName}
          sampleMenu={
            sample && {
              sample,
              beforeSwitch: () => {
                notifyResetting();
                return pending.state.getSnapshot() === "none"
                  ? undefined
                  : pending.commit({ leaving: true });
              },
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
          {!stacked && <aside className={styles["aside"]}>{tableList}</aside>}
          <div className={styles["main"]}>{sqlConsole}</div>
        </div>
      )}
      {/* constraint: 記事と接続しない枠は、入力中を知らせる相手がいないので、キーの列を出さない */}
      <KeyBar embedded={embedded} enabled={!embedded || connected} save={saveButton} />
      {!narrow && (
        <div className={styles["statusBar"]}>
          <StatusBarFrame embedded={embedded} mark={{ "data-element": "ステータスバー" }}>
            {saveStatus}
            <ShortcutsButton onClick={showKeys} />
          </StatusBarFrame>
        </div>
      )}
      {reset.dialog}
      <OtherTabDialog
        isOpen={choosing && conflicted}
        onKeepMine={() => {
          setChoosing(false);
          void session.keepMine();
        }}
        onLoadOther={session.loadOther}
        onClose={() => setChoosing(false)}
      />
      <ShortcutsDialog isOpen={keysOpen} onClose={() => setKeysOpen(false)} screen="sql" />
    </div>
  );
}
