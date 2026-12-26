import { type ReactNode, useReducer, useState, useSyncExternalStore } from "react";

import type { Panes, RuntimeSelection } from "../../domain/runtime/runtimes";
import { type EditorStates, EditorStatesContext } from "../../shared/code-editor/editor-states";
import { useLayoutMode } from "../../shared/layout/useLayoutMode";
import { RuntimeContext, SelectionContext } from "./useRuntimeContext";
import { EditorStatusContext, createEditorStatusStore } from "./useEditorStatus";
import { NarrowPanes } from "./NarrowPanes.container";
import { type BottomTab, initialSelection, selectionReducer } from "./selection.logic";
import type { NodeSession } from "./session.adapter";
import { StatusBar } from "./StatusBar.container";
import { Toolbar } from "./Toolbar.container";
import { WidePanes } from "./WidePanes.container";

/** 下のパネルで最初に開くタブ。`runtimes` の先頭が `sql` のときは SQL を、ほかはログを開く。 */
const initialBottomTab = (selection: RuntimeSelection, panes: Panes): BottomTab =>
  selection.first === "sql" && panes.sql ? "sql" : "log";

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
  const runtime = useSyncExternalStore(session.runtime.subscribe, session.runtime.getSnapshot);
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
        installWarning: session.installWarning,
        ...(session.database && { database: session.database }),
      }}
    >
      <Toolbar embedded={embedded} narrow={mode !== "wide"} session={session} title={title} />
      <SelectionContext value={{ selection, dispatch }}>
        <EditorStatesContext value={editorStates}>
          <EditorStatusContext value={editorStatus}>
            {mode === "wide" ? (
              <WidePanes
                initialBottom={initialBottomTab(runtimes, panes)}
                session={session}
                sql={panes.sql}
              />
            ) : (
              <NarrowPanes database={panes.sql} embedded={embedded} mode={mode} />
            )}
            {mode === "wide" && !embedded && <StatusBar />}
          </EditorStatusContext>
        </EditorStatesContext>
      </SelectionContext>
    </RuntimeContext>
  );
}
