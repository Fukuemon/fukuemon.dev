import { useToast } from "@fukuemon/ui";
import {
  type ReactNode,
  useEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import type { Panes, RuntimeSelection } from "../../../domain/runtime/runtimes";
import { type EditorStates, EditorStatesContext } from "../../../shared/code-editor/editor-states";
import { useDatabaseNotices } from "../../../shared/sql/useDatabaseNotices";
import { SQL_STOPPED_HINT } from "../../../shared/sql/input/sql-hint";
import { useLayoutMode } from "../../../shared/layout/useLayoutMode";
import { type ShortcutActions, ShortcutActionsContext } from "../../../shared/lib/useShortcuts";
import { ShortcutsDialog } from "../../../shared/page-header/ShortcutsDialog";
import { RuntimeContext, SelectionContext } from "../state/useRuntimeContext";
import { EditorStatusContext, createEditorStatusStore } from "../state/useEditorStatus";
import { NarrowPanes, type NarrowPane } from "./NarrowPanes.container";
import { FILE_FAILURE_NOTICE_ID, SQL_TRANSACTION_HINT } from "../session/messages.logic";
import { type BottomTab, initialSelection, selectionReducer } from "../state/selection.logic";
import type { NodeSession } from "../session/session.adapter";
import { ProjectSaveProvider } from "../state/useProjectSave";
import { StatusBar } from "../controls/StatusBar.container";
import { projectEntries } from "../state/tree.logic";
import { Toolbar } from "../controls/Toolbar.container";
import { WidePanes } from "./WidePanes.container";

/** 下のパネルで最初に開くタブ。`runtimes` の先頭が `sql` のときは SQL を、ほかはログを開く。 */
const initialBottomTab = (selection: RuntimeSelection, panes: Panes): BottomTab =>
  selection.first === "sql" && panes.sql ? "sql" : "log";

const noDatabaseStatus = {
  subscribe: () => () => undefined,
  getSnapshot: () => undefined,
};

/**
 * Node の実行環境の画面。ページのヘッダと、配置（広い、狭い）に合わせたペインを並べ、ペインが読む実行環境と選択の状態を Context で渡す。
 * title は、ページのヘッダの題で、埋め込みのときは渡さない。
 */
export function NodeLayout({
  session,
  embedded,
  panes,
  selection: runtimes,
  title,
}: {
  session: NodeSession;
  embedded: boolean;
  panes: Panes;
  selection: RuntimeSelection;
  title?: ReactNode;
}) {
  const { project } = session;
  const [selection, dispatch] = useReducer(selectionReducer, project.open, initialSelection);
  // constraint: 配置が替わってエディタを作り直しても、ファイルごとの元に戻す履歴とカーソルを残す
  const [editorStates] = useState<EditorStates>(() => new Map());
  // constraint: SQL のペインの入力欄の履歴は、ファイルのパスと混ざらないよう別の入れ物に保つ。結果の表は残さない
  const [sqlEditorStates] = useState<EditorStates>(() => new Map());
  const [editorStatus] = useState(() => createEditorStatusStore({ autoFocus: !embedded }));
  const mode = useLayoutMode();
  // constraint: 記事の一覧は、開いた時点（保存から戻したファイルを含む）にディレクトリがあれば開く。配置が替わっても、初期の状態に戻しても、訪問者が選んだ開閉を保つ
  const [filesOpen, setFilesOpen] = useState(() =>
    (
      session.workspace.getSnapshot().files?.tree.getSnapshot() ?? projectEntries(project.files)
    ).some((entry) => entry.kind === "directory"),
  );
  const runtime = useSyncExternalStore(session.runtime.subscribe, session.runtime.getSnapshot);
  const [narrowPane, setNarrowPane] = useState<NarrowPane>("editor");
  // constraint: 広い配置から狭い配置に替えたときは、エディタのタブから始める
  if (mode === "wide" && narrowPane !== "editor") setNarrowPane("editor");
  const databaseStatus = session.database?.status ?? noDatabaseStatus;
  const database = useSyncExternalStore(databaseStatus.subscribe, databaseStatus.getSnapshot);
  const sqlResets = useSyncExternalStore(
    session.sqlResets.subscribe,
    session.sqlResets.getSnapshot,
  );
  // constraint: SQL のペインは隠れるか作り直されるので、トランザクションの状態はここで持つ。初期の状態に戻す前の実行の結果は数えない
  const [transaction, setTransaction] = useState({ resets: sqlResets, open: false });
  // constraint: 停止した DB のトランザクションは残らないので、記録を消して、戻った後に通知を復活させない
  if (database?.kind === "stopped" && transaction.open) {
    setTransaction({ ...transaction, open: false });
  }
  useDatabaseNotices({
    database,
    stoppedHint: SQL_STOPPED_HINT,
    transactionHint:
      transaction.open && transaction.resets === sqlResets ? SQL_TRANSACTION_HINT : undefined,
  });
  // constraint: FilesPane は配置が替わると作り直されるので、残った失敗の通知はここで消す
  const { removeNotice } = useToast();
  useEffect(
    () => session.recoveries.subscribe(() => removeNotice(FILE_FAILURE_NOTICE_ID)),
    [session, removeNotice],
  );
  const shortcutsRef = useRef<ShortcutActions>({});
  const [keysOpen, setKeysOpen] = useState(false);
  const showKeys = () => setKeysOpen(true);
  const showLog = () => {
    dispatch({ type: "select-bottom", tab: "log" });
    dispatch({ type: "select-log", tab: "log" });
    setNarrowPane("log");
  };
  return (
    <RuntimeContext
      value={{
        project,
        embedded,
        runtime,
        workspace: session.workspace,
        start: session.start,
        sqlQuery: session.sqlQuery,
        setSqlQuery: session.setSqlQuery,
        sqlEditorStates,
        sqlResets: session.sqlResets,
        startup: session.startup,
        unsavedPaths: session.unsavedPaths,
        unsavablePaths: session.unsavablePaths,
        installWarning: session.installWarning,
        pendingReset: session.pendingReset,
        onSqlRun: (resets, response) =>
          setTransaction({
            resets,
            open: !("error" in response) && response.inTransaction === true,
          }),
        ...(session.database && { database: session.database }),
      }}
    >
      <ProjectSaveProvider embedded={embedded} session={session}>
        <Toolbar
          embedded={embedded}
          narrow={mode !== "wide"}
          onShowKeys={showKeys}
          onShowLog={showLog}
          session={session}
          shortcutsRef={shortcutsRef}
          title={title}
        />
        <ShortcutsDialog isOpen={keysOpen} onClose={() => setKeysOpen(false)} screen="node" />
        <SelectionContext value={{ selection, dispatch }}>
          <EditorStatesContext value={editorStates}>
            <EditorStatusContext value={editorStatus}>
              <ShortcutActionsContext value={shortcutsRef}>
                {mode === "wide" ? (
                  <WidePanes
                    embedded={embedded}
                    filesOpen={filesOpen}
                    onToggleFiles={() => setFilesOpen((open) => !open)}
                    initialBottom={initialBottomTab(runtimes, panes)}
                    sql={panes.sql}
                  />
                ) : (
                  <NarrowPanes
                    database={panes.sql}
                    embedded={embedded}
                    footer={<StatusBar details={false} embedded={embedded} />}
                    mode={mode}
                    onSelectPane={setNarrowPane}
                    pane={narrowPane}
                  />
                )}
              </ShortcutActionsContext>
              {mode === "wide" && (
                <StatusBar details={!embedded} embedded={embedded} onShowKeys={showKeys} />
              )}
            </EditorStatusContext>
          </EditorStatesContext>
        </SelectionContext>
      </ProjectSaveProvider>
    </RuntimeContext>
  );
}
