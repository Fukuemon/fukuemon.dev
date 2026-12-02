import {
  EditorFrame,
  FileDrawer,
  FileTree,
  HttpExchangeDetail,
  ConsoleEntryList,
  HttpExchangeList,
  IconButton,
  Link,
  PageLoading,
  PaneTabs,
  SplitPane,
  TerminalFrame,
} from "@fukuemon/ui";
import { type ReactNode, Suspense, use, useReducer, useState, useSyncExternalStore } from "react";

import {
  DATABASE_ICON,
  EDITOR_ICON,
  FOLDER_ICON,
  NETWORK_ICON,
  OUTPUT_ICON,
  PREVIEW_ICON,
  TERMINAL_ICON,
} from "../layout/icons";
import { usePaneFocus } from "../layout/usePaneFocus";
import { type LayoutMode, useLayoutMode } from "../layout/useLayoutMode";

import { type EditorStates, EditorStatesContext } from "../code-editor/editor-states";
import { SITE_ORIGIN } from "../project/project";
import { BottomTabs } from "./BottomTabs";
import { ConsolePane } from "./ConsolePane";
import { RuntimeContext, SelectionContext, useSelection } from "./context";
import { EditorPane } from "./EditorPane";
import { FilesPane } from "./FilesPane";
import { HttpDetailPane, HttpListPane } from "./HttpPane";
import { BOOT_LABEL } from "./messages";
import { type ScreenLoad, createScreenOpener } from "./open";
import { PreviewPane, PreviewPending } from "./PreviewPane";
import type { Panes, RuntimeSelection } from "./runtimes";
import {
  type BottomTab,
  type SelectionAction,
  initialSelection,
  selectionReducer,
} from "./selection";
import type { NodeSession } from "./session";
import { SqlOnlyView } from "./sql-only/SqlOnlyView";
import { SqlPane } from "./SqlPane";
import { TerminalPane } from "./TerminalPane";
import { RestartButton, Toolbar } from "./Toolbar";

const openScreen = createScreenOpener();

const pendingState = { kind: "pending" } as const;

/**
 * SplitPane の領域を、ペインで埋める。ToolPane は高さを持たないので、縦の flex で広げる。
 * SplitPane の領域は外にはみ出す描画を切るので、フォーカスの輪が入る 4px の余白を、全てのペインに取る。
 */
function Pane({
  fallback,
  editorFocusRing = false,
  flush = false,
  inTab = false,
  children,
}: {
  fallback: ReactNode;
  /** 中の CodeMirror にフォーカスがあるときに、ペインを輪で囲む。 */
  editorFocusRing?: boolean;
  /** 記事の枠の中で 1 つずつ出すときに、余白と角の丸めを外し、ペインの面を枠いっぱいに置く（docs/adr/0073-layered-panes-and-radius-in-playground.md）。 */
  flush?: boolean;
  /** 狭い配置のタブで 1 つずつ出すときに、仕切りのための 4px の余白を外し、ペインの縁をタブの帯の縁にそろえる。 */
  inTab?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={flush || inTab ? "size-full" : "size-full p-1"}>
      <div
        className={[
          "flex size-full flex-col [&>section]:flex-1",
          !flush && "rounded-pane",
          editorFocusRing &&
            (flush ? "has-[.cm-focused]:focus-ring-inset" : "has-[.cm-focused]:focus-ring"),
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <Suspense fallback={fallback}>{children}</Suspense>
      </div>
    </div>
  );
}

const filesFallback = <FileTree items={[]} onSelect={() => undefined} state={pendingState} />;
const editorFallback = (
  <EditorFrame files={[]} onSelect={() => undefined} state={pendingState}>
    {() => null}
  </EditorFrame>
);
const previewFallback = <PreviewPending />;
const terminalFallback = <TerminalFrame state={pendingState}>{() => null}</TerminalFrame>;
const consoleFallback = <ConsoleEntryList entries={[]} state={pendingState} />;
const sqlFallback = (
  <EditorFrame files={[]} onSelect={() => undefined} state={pendingState} title="SQL">
    {() => null}
  </EditorFrame>
);

// 高さの低い画面では、題を読み上げだけに残す（docs/adr/0072-short-landscape-layout-in-playground.md）
const title = (
  <h1 className="font-heading text-heading-sm font-semibold text-text short:sr-only">
    コードの実行環境
  </h1>
);

/**
 * HTTP の流れのペイン。一覧と、選んだ通信の詳細を、仕切りで分けて並べる。
 * PC の配置の下のタブと横の狭い配置では左右に、縦の狭い配置では上下に並べる。
 */
function HttpPanes({ orientation = "horizontal" }: { orientation?: "horizontal" | "vertical" }) {
  return (
    <SplitPane
      label={orientation === "horizontal" ? "HTTP の一覧の幅" : "HTTP の一覧の高さ"}
      orientation={orientation}
      primary={
        <Pane
          fallback={
            <HttpExchangeList
              actors={[]}
              exchanges={[]}
              onSelect={() => undefined}
              state={pendingState}
            />
          }
        >
          <HttpListPane />
        </Pane>
      }
      secondary={
        <Pane fallback={<HttpExchangeDetail actors={[]} state={pendingState} />}>
          <HttpDetailPane />
        </Pane>
      }
    />
  );
}

/** PC の配置。ファイルの木、エディタ、プレビュー、下のパネル（ログ、コンソール、ネットワーク、SQL）を並べ、仕切りで幅と高さを変える。 */
function WidePanes({
  session,
  sql,
  initialBottom,
}: {
  session: NodeSession;
  sql: boolean;
  initialBottom: BottomTab;
}) {
  return (
    // ペインの包みの 4px の余白を外へ出し、画面の縁とペインの間を 6px にする（docs/adr/0073-layered-panes-and-radius-in-playground.md）
    <div className="-m-1 min-h-0 flex-1">
      <SplitPane
        defaultSize={20}
        label="ファイルのツリーの幅"
        primary={
          <Pane fallback={filesFallback}>
            <FilesPane />
          </Pane>
        }
        secondary={
          <SplitPane
            defaultSize={58}
            label="端末の高さ"
            orientation="vertical"
            primary={
              <SplitPane
                label="エディタとプレビューの幅"
                primary={
                  <Pane editorFocusRing fallback={editorFallback}>
                    <EditorPane />
                  </Pane>
                }
                secondary={
                  <Pane fallback={previewFallback}>
                    <PreviewPane />
                  </Pane>
                }
              />
            }
            secondary={
              <BottomTabs
                actions={<RestartButton session={session} />}
                consolePane={
                  <Pane fallback={consoleFallback}>
                    <ConsolePane />
                  </Pane>
                }
                http={<HttpPanes />}
                initial={initialBottom}
                log={
                  <Pane fallback={terminalFallback}>
                    <TerminalPane />
                  </Pane>
                }
                {...(sql && {
                  sql: (
                    <Pane editorFocusRing fallback={sqlFallback}>
                      <SqlPane />
                    </Pane>
                  ),
                })}
              />
            }
          />
        }
      />
    </div>
  );
}

const NARROW_PANES = ["editor", "terminal", "console", "preview", "sql", "http"] as const;
type NarrowPane = (typeof NARROW_PANES)[number];

/**
 * 狭い配置。ファイルの木をドロワーで出し、エディタ、ログ、コンソール、プレビュー、ネットワークをタブで 1 つずつ出す。SQL のパネルを出すときは、プレビューの後に SQL のタブを足す。
 * ドロワーでファイルを選ぶと、ドロワーを閉じてエディタのタブに替える。フォルダの行は開閉だけをし、ドロワーを閉じない。
 */
function NarrowPanes({
  mode,
  embedded,
  database,
}: {
  mode: Exclude<LayoutMode, "wide">;
  embedded: boolean;
  database: boolean;
}) {
  const { selection, dispatch } = useSelection();
  const [pane, setPane] = useState<NarrowPane>("editor");
  const [isDrawerOpen, setDrawerOpen] = useState(false);
  const { rootRef, focusEditor } = usePaneFocus();
  const dispatchInDrawer = (action: SelectionAction) => {
    dispatch(action);
    if (action.type === "select-item" && action.isFile) {
      setDrawerOpen(false);
      setPane("editor");
      focusEditor();
    }
  };
  return (
    <div className="min-h-0 flex-1" ref={rootRef}>
      <PaneTabs
        items={[
          {
            id: "editor",
            label: "エディタ",
            icon: EDITOR_ICON,
            content: (
              <Pane editorFocusRing fallback={editorFallback} flush={embedded} inTab>
                <EditorPane />
              </Pane>
            ),
          },
          {
            id: "terminal",
            label: "ログ",
            icon: TERMINAL_ICON,
            content: (
              <Pane fallback={terminalFallback} flush={embedded} inTab>
                <TerminalPane />
              </Pane>
            ),
          },
          {
            id: "console",
            label: "コンソール",
            icon: OUTPUT_ICON,
            content: (
              <Pane fallback={consoleFallback} flush={embedded} inTab>
                <ConsolePane />
              </Pane>
            ),
          },
          {
            id: "preview",
            label: "プレビュー",
            icon: PREVIEW_ICON,
            content: (
              <Pane fallback={previewFallback} flush={embedded} inTab>
                <PreviewPane />
              </Pane>
            ),
          },
          ...(database
            ? [
                {
                  id: "sql",
                  label: "SQL",
                  icon: DATABASE_ICON,
                  content: (
                    <Pane editorFocusRing fallback={sqlFallback} flush={embedded} inTab>
                      <SqlPane />
                    </Pane>
                  ),
                },
              ]
            : []),
          {
            id: "http",
            label: "ネットワーク",
            icon: NETWORK_ICON,
            content: (
              // 一覧と詳細の包みの 4px の余白を外へ出し、ペインの縁をほかのタブのペインにそろえる
              <div className="-m-1 flex min-h-0 flex-1 flex-col">
                <HttpPanes orientation={mode === "narrow" ? "vertical" : "horizontal"} />
              </div>
            ),
          },
        ]}
        label="ペイン"
        leading={
          <IconButton icon={FOLDER_ICON} label="ファイル" onClick={() => setDrawerOpen(true)} />
        }
        onSelect={(id) => setPane(NARROW_PANES.find((name) => name === id) ?? "editor")}
        flush={embedded}
        placement={mode === "short" ? "start" : embedded ? "top" : "bottom"}
        selectedId={pane}
      />
      <FileDrawer
        description="ファイルを選ぶと、エディタで開きます"
        initialFocus='[role="treeitem"][tabindex="0"]'
        isOpen={isDrawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="コードの実行環境"
      >
        <SelectionContext value={{ selection, dispatch: dispatchInDrawer }}>
          <Pane fallback={filesFallback}>
            <FilesPane />
          </Pane>
        </SelectionContext>
      </FileDrawer>
    </div>
  );
}

/** 下のパネルで最初に開くタブ。`runtimes` の先頭が `sql` のときは SQL を、ほかはログを開く。 */
const initialBottomTab = (selection: RuntimeSelection, panes: Panes): BottomTab =>
  selection.first === "sql" && panes.sql ? "sql" : "terminal";

function NodeLayout({
  session,
  embedded,
  panes,
  selection: runtimes,
}: {
  session: NodeSession;
  embedded: boolean;
  panes: Panes;
  selection: RuntimeSelection;
}) {
  const { project } = session;
  const [selection, dispatch] = useReducer(selectionReducer, project.open, initialSelection);
  // 配置が替わってエディタを作り直しても、ファイルごとの元に戻す履歴とカーソルを残す
  const [editorStates] = useState<EditorStates>(() => new Map());
  // SQL のペインの入力欄の履歴は、ファイルのパスと混ざらないよう別の入れ物に保つ。結果の表は残さない
  const [sqlEditorStates] = useState<EditorStates>(() => new Map());
  const mode = useLayoutMode();
  const runtime = useSyncExternalStore(session.runtime.subscribe, session.runtime.getSnapshot);
  return (
    <RuntimeContext
      value={{
        project,
        runtime,
        sqlQuery: session.sqlQuery,
        setSqlQuery: session.setSqlQuery,
        sqlEditorStates,
        sqlResets: session.sqlResets,
        startup: session.startup,
        ...(session.database && { database: session.database }),
      }}
    >
      <Toolbar
        embedded={embedded}
        narrow={mode !== "wide"}
        session={session}
        title={!embedded && title}
      />
      <SelectionContext value={{ selection, dispatch }}>
        <EditorStatesContext value={editorStates}>
          {mode === "wide" ? (
            <WidePanes
              initialBottom={initialBottomTab(runtimes, panes)}
              session={session}
              sql={panes.sql}
            />
          ) : (
            <NarrowPanes database={panes.sql} embedded={embedded} mode={mode} />
          )}
        </EditorStatesContext>
      </SelectionContext>
    </RuntimeContext>
  );
}

/** 開いたプロジェクトが無いか、`runtimes` で選んだ実行環境で動かせないときの案内。 */
function NotFound({ embedded }: { embedded: boolean }) {
  return (
    <div className="mx-auto flex w-full max-w-page min-w-0 flex-col gap-4">
      {!embedded && title}
      <div className="flex flex-col gap-2 p-3" data-testid="playground-code-not-found">
        <p className="text-body text-text">
          プロジェクトが見つかりません。プレイグラウンドの一覧から開き直してください。
        </p>
        <Link data-testid="playground-code-list-link" href={`${SITE_ORIGIN}/playground`}>
          プレイグラウンドの一覧へ
        </Link>
      </div>
    </div>
  );
}

/**
 * ページの地。ペインを並べる画面は、画面の高さに収める。
 * SQL のパネルだけの画面と案内の画面は、PC の配置では地の上に記事と同じ幅の列を置き、ページを縦に送る。
 * 記事に埋め込んだ狭い配置では、地を出さず、ペインの面を枠いっぱいに置く（docs/adr/0073-layered-panes-and-radius-in-playground.md）。
 */
function CodeMain({
  embedded,
  column,
  children,
}: {
  embedded: boolean;
  column: boolean;
  children: ReactNode;
}) {
  const mode = useLayoutMode();
  const className =
    column && mode === "wide"
      ? "min-h-dvh min-w-0 bg-surface-ground p-1.5"
      : embedded && mode !== "wide"
        ? "flex h-dvh min-w-0 flex-col bg-surface-pane"
        : "flex h-dvh min-w-0 flex-col gap-1.5 bg-surface-ground p-1.5";
  return <main className={className}>{children}</main>;
}

function Screen({ load, embedded }: { load: ScreenLoad; embedded: boolean }) {
  switch (load.kind) {
    case "failed":
      return (
        <CodeMain column embedded={embedded}>
          <NotFound embedded={embedded} />
        </CodeMain>
      );
    case "sql":
      return (
        <CodeMain column embedded={embedded}>
          <SqlOnlyView
            embedded={embedded}
            session={load.session}
            title={!embedded && title}
            transactionHint={load.nodeDatabase}
          />
        </CodeMain>
      );
    case "node":
      return (
        <CodeMain column={false} embedded={embedded}>
          <NodeLayout
            embedded={embedded}
            panes={load.panes}
            selection={load.selection}
            session={load.session}
          />
        </CodeMain>
      );
  }
}

function CodeTool({ search, embedded }: { search: string; embedded: boolean }) {
  return <Screen embedded={embedded} load={use(openScreen(search))} />;
}

/**
 * コードの実行環境のページ。search params の `runtimes` で、出すペインと起動する実行環境を選ぶ（ADR-0046 の Decision 2）。
 * 埋め込みのときは、ページのヘッダの代わりにツールバーを出す。高さの低い画面では、題を出さない。
 */
export function CodePage({ search, embedded }: { search: string; embedded: boolean }) {
  return (
    <Suspense
      fallback={
        <CodeMain column={false} embedded={embedded}>
          <PageLoading label={BOOT_LABEL} />
        </CodeMain>
      }
    >
      <CodeTool embedded={embedded} search={search} />
    </Suspense>
  );
}
