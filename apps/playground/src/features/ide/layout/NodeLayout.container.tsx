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
import {
  CarriedFocusContext,
  CarriedSqlFocusContext,
  createCarriedFocus,
  EmbeddedEditorContext,
} from "../../../shared/code-editor/carried-focus";
import { type EditorStates, EditorStatesContext } from "../../../shared/code-editor/editor-states";
import { FloatingNoticeButton } from "../../../shared/notices/FloatingNoticeButton";
import { isDatabaseUnavailable } from "../../../shared/sql/database-access.logic";
import { useDatabaseNotices } from "../../../shared/sql/useDatabaseNotices";
import { takeoverOf } from "../../../shared/sql/takeover.adapter";
import { SQL_STOPPED_HINT } from "../../../shared/sql/input/sql-hint";
import { type ShortcutActions, ShortcutActionsContext } from "../../../shared/lib/useShortcuts";
import { ShortcutsDialog } from "../../../shared/page-header/ShortcutsDialog";
import { RuntimeContext, SelectionContext } from "../state/useRuntimeContext";
import { EditorStatusContext, createEditorStatusStore } from "../state/useEditorStatus";
import { NarrowPanes, type NarrowPane } from "./NarrowPanes.container";
import { nodeArticlePanes } from "./article-panes.logic";
import { articleLink } from "../../../infrastructure/article-link/article-connection";
import { useArticleFrame } from "../../../infrastructure/article-link/useArticleFrame";
import { useArticleFrameFocus } from "../../../infrastructure/article-link/useArticleFrameFocus";
import { usePaneRequest } from "../../../shared/layout/usePaneRequest";
import { PreviewViewsContext, usePreviewViews } from "../preview/usePreviewViews";
import { FILE_FAILURE_NOTICE_ID, SQL_TRANSACTION_HINT } from "../session/messages.logic";
import {
  type BottomTab,
  initialSelection,
  type SelectionAction,
  selectionReducer,
} from "../state/selection.logic";
import type { NodeSession } from "../session/session.adapter";
import { ProjectSaveProvider } from "../state/useProjectSave";
import { NodeKeyBar } from "../controls/NodeKeyBar.container";
import { StatusBar } from "../controls/StatusBar.container";
import { projectEntries } from "../state/tree.logic";
import { Toolbar } from "../controls/Toolbar.container";
import { useSessionRestart } from "../controls/useToolbar";
import { ServerFailureAnnouncer } from "./ServerFailureAnnouncer.container";
import { useBottomCollapse } from "./useBottomCollapse";
import { WidePanes } from "./WidePanes.container";

/** 下のパネルで最初に開くタブ。`runtimes` の先頭が `sql` のときは SQL を、ほかはログを開く。 */
const initialBottomTab = (selection: RuntimeSelection, panes: Panes): BottomTab =>
  selection.first === "sql" && panes.sql ? "sql" : "log";

/** 下のパネルのタブに当たる、狭い配置のペイン。ER 図は SQL のペインの中にある。 */
const paneOfTab = (tab: BottomTab): NarrowPane => (tab === "er" ? "sql" : tab);

const noDatabaseStatus = {
  subscribe: () => () => undefined,
  getSnapshot: () => undefined,
};

/**
 * Node の実行環境の画面。ページのヘッダと、配置（広い、狭い）に合わせたペインを並べ、ペインが読む実行環境と選択の状態を Context で渡す。
 * title は、ページのヘッダの題で、埋め込みのときは渡さない。
 * projectId は、記事の枠で開いた教材の ID で、あるときだけ記事と接続する。記事のバーがペインを切り替える間は、幅と高さにかかわらず、タブの帯を出さない狭い配置にする。
 * 記事と接続した枠は、ほかの間、高さが 500px 以上なら、幅にかかわらず上下の配置にする。
 */
export function NodeLayout({
  session,
  embedded,
  panes,
  selection: runtimes,
  title,
  projectId,
}: {
  session: NodeSession;
  embedded: boolean;
  panes: Panes;
  selection: RuntimeSelection;
  title?: ReactNode;
  projectId?: string | undefined;
}) {
  const { project } = session;
  const [selection, dispatch] = useReducer(selectionReducer, project.open, initialSelection);
  // constraint: 配置が替わってエディタを作り直しても、ファイルごとの元に戻す履歴とカーソルを残す
  const [editorStates] = useState<EditorStates>(() => new Map());
  // constraint: 配置が替わると EditorPane ごと作り直されるので、フォーカスの引き継ぎはここで持つ
  const [carriedFocus] = useState(createCarriedFocus);
  const [carriedSqlFocus] = useState(createCarriedFocus);
  // constraint: SQL のペインの入力欄の履歴は、ファイルのパスと混ざらないよう別の入れ物に保つ。結果の表は残さない
  const [sqlEditorStates] = useState<EditorStates>(() => new Map());
  const [editorStatus] = useState(() => createEditorStatusStore({ autoFocus: !embedded }));
  const { mode, narrowWidth, connected, controlled, actionsInFrame, stacked, statusRow, layout } =
    useArticleFrame(projectId);
  // constraint: 記事の一覧は、開いた時点（保存から戻したファイルを含む）にディレクトリがあれば開く。配置が替わっても、初期の状態に戻しても、訪問者が選んだ開閉を保つ
  const [hasDirectory] = useState(() =>
    (
      session.workspace.getSnapshot().files?.tree.getSnapshot() ?? projectEntries(project.files)
    ).some((entry) => entry.kind === "directory"),
  );
  const [chosenFilesOpen, setFilesOpen] = useState<boolean>();
  const runtime = useSyncExternalStore(session.runtime.subscribe, session.runtime.getSnapshot);
  const restart = useSessionRestart(session);
  const [chosenPane, setNarrowPane] = useState<NarrowPane>();
  // constraint: 「ログ」を選んでいるまま段を手で送った後も、「ログを見る」と記事の要求で段を送り直すために数える
  const [revealRequests, setRevealRequests] = useState(0);
  const requestReveal = () => setRevealRequests((count) => count + 1);
  const wide = mode === "wide" && !connected;
  const collapsible = wide && !embedded;
  const { collapse, watcher } = useBottomCollapse(session, collapsible);
  const filesOpen = chosenFilesOpen ?? (hasDirectory && !(stacked && narrowWidth));
  // constraint: 広い配置から狭い配置に替えたときは、エディタのタブから始める。記事と接続した枠は、選んでいるペインを変えない
  if (!connected && mode === "wide" && chosenPane !== undefined) setNarrowPane(undefined);
  if (connected && chosenPane === undefined) {
    setNarrowPane(stacked ? paneOfTab(selection.bottom ?? "preview") : "editor");
  }
  const narrowPane = chosenPane ?? "editor";
  // constraint: 記事の枠は配置が替わっても同じペインを出すので、下のタブ、狭い配置のペイン、SQL の切り替えの選択をそろえる
  const choosePane = (pane: NarrowPane) => {
    setNarrowPane(pane);
    if (projectId === undefined || pane === "editor") return;
    const tab = pane === "sql" && selection.switched === "er" ? "er" : pane;
    dispatch({ type: "select-bottom", tab });
  };
  const select = (action: SelectionAction) => {
    dispatch(action);
    if (projectId === undefined) return;
    if (action.type === "select-switch") {
      setNarrowPane("sql");
      dispatch({ type: "select-bottom", tab: action.item === "er" ? "er" : "sql" });
    }
    if (action.type !== "select-bottom") return;
    setNarrowPane(paneOfTab(action.tab));
    if (action.tab === "er") dispatch({ type: "select-switch", item: "er" });
    if (action.tab === "sql" && selection.switched === "er") {
      dispatch({ type: "select-switch", item: "result" });
    }
  };
  const { rootRef, focusEditor, focusPane } = usePaneRequest(
    articleLink,
    (pane) => {
      if (pane === "sql" && !panes.sql) return undefined;
      choosePane(pane);
      requestReveal();
      return pane;
    },
    projectId !== undefined,
  );
  useArticleFrameFocus(projectId, () => focusPane(narrowPane), {
    layout,
    narrow: !wide && !stacked,
    onEditor: narrowPane === "editor",
  });
  const previewViews = usePreviewViews(runtime);
  const databaseStatus = session.database?.status ?? noDatabaseStatus;
  const database = useSyncExternalStore(databaseStatus.subscribe, databaseStatus.getSnapshot);
  const sqlResets = useSyncExternalStore(
    session.sqlResets.subscribe,
    session.sqlResets.getSnapshot,
  );
  // constraint: SQL のペインは隠れるか作り直されるので、トランザクションの状態はここで持つ。初期の状態に戻す前の実行の結果は数えない
  const [transaction, setTransaction] = useState({ resets: sqlResets, open: false });
  // constraint: 停止した DB と開けない DB のトランザクションは残らないので、記録を消して、戻った後に通知を復活させない
  if ((database?.kind === "stopped" || isDatabaseUnavailable(database)) && transaction.open) {
    setTransaction({ ...transaction, open: false });
  }
  useDatabaseNotices({
    database,
    takeover: session.database && takeoverOf(session.database),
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
    collapse.expand();
    requestReveal();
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
        onScreenShown: session.markScreenShown,
        screenShown: session.screenShown,
        serverFailure: session.serverFailure,
        uncovered: session.uncovered,
        previousPorts: session.previousPorts,
        restoredPort: session.restoredPort,
        commandListening: session.commandListening,
        onScreenTimedOut: session.markScreenTimedOut,
        onRestart: restart,
        busy: session.busy,
        pendingReset: session.pendingReset,
        onSqlRun: (resets, response) =>
          setTransaction({
            resets,
            open: !("error" in response) && response.inTransaction === true,
          }),
        ...(session.database && { database: session.database }),
      }}
    >
      {watcher}
      <ServerFailureAnnouncer session={session} />
      <ProjectSaveProvider embedded={embedded} session={session} stacked={stacked}>
        <Toolbar
          embedded={embedded}
          narrow={!wide && !stacked}
          controlled={controlled}
          actionsInFrame={actionsInFrame}
          article={
            projectId === undefined
              ? undefined
              : { project: projectId, panes: nodeArticlePanes(panes.sql), pane: narrowPane }
          }
          onShowKeys={showKeys}
          onShowLog={showLog}
          session={session}
          shortcutsRef={shortcutsRef}
          title={title}
        />
        <ShortcutsDialog isOpen={keysOpen} onClose={() => setKeysOpen(false)} screen="node" />
        <SelectionContext value={{ selection, dispatch: select }}>
          <EditorStatesContext value={editorStates}>
            <EmbeddedEditorContext value={embedded}>
              <CarriedFocusContext value={carriedFocus}>
                <CarriedSqlFocusContext value={carriedSqlFocus}>
                  <EditorStatusContext value={editorStatus}>
                    <PreviewViewsContext value={previewViews}>
                      <ShortcutActionsContext value={shortcutsRef}>
                        {wide || stacked ? (
                          <WidePanes
                            stacked={stacked}
                            narrowWidth={stacked && narrowWidth}
                            embedded={embedded}
                            filesOpen={filesOpen}
                            onToggleFiles={() => setFilesOpen(!filesOpen)}
                            initialBottom={initialBottomTab(runtimes, panes)}
                            sql={panes.sql}
                            revealKey={revealRequests}
                            onReveal={requestReveal}
                            {...(collapsible && { collapse })}
                          />
                        ) : (
                          <NarrowPanes
                            controlled={controlled}
                            actionsInFrame={actionsInFrame}
                            rootRef={rootRef}
                            focusEditor={focusEditor}
                            database={panes.sql}
                            embedded={embedded}
                            footer={
                              statusRow ? (
                                <StatusBar details={false} embedded={embedded} />
                              ) : (
                                <FloatingNoticeButton />
                              )
                            }
                            mode={mode === "wide" ? "narrow" : mode}
                            onSelectPane={choosePane}
                            pane={narrowPane}
                          />
                        )}
                      </ShortcutActionsContext>
                      {(wide || stacked) && (
                        <StatusBar details={!embedded} embedded={embedded} onShowKeys={showKeys} />
                      )}
                      {/* constraint: 記事と接続しない枠は、入力中を知らせる相手がいないので、キーの列を出さない */}
                      <NodeKeyBar embedded={embedded} enabled={!embedded || connected} />
                    </PreviewViewsContext>
                  </EditorStatusContext>
                </CarriedSqlFocusContext>
              </CarriedFocusContext>
            </EmbeddedEditorContext>
          </EditorStatesContext>
        </SelectionContext>
      </ProjectSaveProvider>
    </RuntimeContext>
  );
}
