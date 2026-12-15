import {
  Button,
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
  PREVIEW_ICON,
  TERMINAL_ICON,
} from "../shared/layout/Icons";
import { usePaneFocus } from "../shared/layout/usePaneFocus";
import { type LayoutMode, useLayoutMode } from "../shared/layout/useLayoutMode";

import { type EditorStates, EditorStatesContext } from "../shared/code-editor/editor-states";
import { useEditorFocusOrigin } from "../shared/code-editor/useEditorFocusOrigin";
import type { LoadFailed } from "../data/project/project";
import { BottomTabs } from "../features/node-workspace/BottomTabs";
import { ConsolePane } from "../features/node-workspace/ConsolePane";
import { RuntimeContext, SelectionContext, useSelection } from "../features/node-workspace/context";
import {
  createEditorStatusStore,
  EditorStatusContext,
} from "../features/node-workspace/editor-status";
import { EditorPane } from "../features/node-workspace/EditorPane";
import { FilesPane } from "../features/node-workspace/FilesPane";
import { HttpDetailPane, HttpListPane } from "../features/node-workspace/HttpPane";
import { LogPane } from "../features/node-workspace/LogPane";
import { BOOT_LABEL } from "./messages";
import { type ScreenLoad, createScreenOpener } from "./open";
import { PreviewPane } from "../features/node-workspace/PreviewPane";
import { PreviewPending } from "../features/node-workspace/PreviewPending";
import type { Panes, RuntimeSelection } from "../domain/runtime/runtimes";
import {
  type BottomTab,
  type SelectionAction,
  initialSelection,
  selectionReducer,
} from "../features/node-workspace/selection";
import type { NodeSession } from "../features/node-workspace/session";
import { SqlOnlyView } from "../features/sql-workspace/SqlOnlyView";
import { ErPane } from "../features/node-workspace/ErPane";
import { SqlPane } from "../features/node-workspace/SqlPane";
import { StatusBar } from "../features/node-workspace/StatusBar";
import { PLAYGROUND_LIST_URL, RestartButton, Toolbar } from "./Toolbar";

const openScreen = createScreenOpener();

const pendingState = { kind: "pending" } as const;

/**
 * SplitPane の領域を、ペインで埋める。ToolPane は高さを持たないので、縦の flex で広げる。
 * ペインの間は空けないので、フォーカスの輪はペインの内側に引く（apps/playground/adr/flush-panes.md）。
 * 輪は包みの ::after に引く。CodeMirror のエディタは位置を指定した要素に背景を塗るので、包み自身の outline はその面に隠れる（packages/ui/adr/inset-focus-ring.md）。
 * エディタの輪は、キーの操作でエディタに入ったときだけ引く。押して入ったときは、カーソルと今の行の面で示す（apps/playground/DesignDoc.md）。
 */
function Pane({
  fallback,
  editorFocusRing = false,
  testId,
  children,
}: {
  fallback: ReactNode;
  /** 包みに付ける `data-testid`。読み込みを待つ間の中身にも付く。 */
  testId?: string;
  /** 中の CodeMirror にキーの操作でフォーカスが入ったときに、ペインを輪で囲む。 */
  editorFocusRing?: boolean;
  children: ReactNode;
}) {
  const focusOrigin = useEditorFocusOrigin();
  return (
    <div
      className={
        editorFocusRing
          ? "relative flex size-full flex-col data-[editor-focus=keyboard]:has-[.cm-focused]:after:pointer-events-none data-[editor-focus=keyboard]:has-[.cm-focused]:after:absolute data-[editor-focus=keyboard]:has-[.cm-focused]:after:inset-0 data-[editor-focus=keyboard]:has-[.cm-focused]:after:z-10 data-[editor-focus=keyboard]:has-[.cm-focused]:after:focus-ring-inset [&>section]:flex-1"
          : "flex size-full flex-col [&>section]:flex-1"
      }
      data-testid={testId}
      {...(editorFocusRing ? focusOrigin : {})}
    >
      <Suspense fallback={fallback}>{children}</Suspense>
    </div>
  );
}

const filesFallback = <FileTree items={[]} onSelect={() => undefined} state={pendingState} />;
const sidebarFilesFallback = (
  <FileTree items={[]} onSelect={() => undefined} sidebar state={pendingState} />
);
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
const erFallback = (
  <EditorFrame files={[]} onSelect={() => undefined} state={pendingState} title="ER 図">
    {() => null}
  </EditorFrame>
);

/** 高さの低い画面では、題を読み上げだけに残す（apps/playground/adr/narrow-layout.md）。 */
const title = (
  <h1 className="font-heading text-heading-sm font-semibold text-text short:sr-only">
    コードの実行環境
  </h1>
);
// 狭い配置のヘッダは 1 段に収めるので、題を読み上げだけに残し、プロジェクトの名前を見せる
const srTitle = <h1 className="sr-only">コードの実行環境</h1>;
// 広い配置のヘッダの帯では、帯の高さ 40px（触る端末では 44px）に収まる大きさにする（apps/playground/DesignDoc.md）
const bandTitle = (
  <h1 className="font-heading text-label-compact font-semibold text-text short:sr-only">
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
          testId="playground-code-http-list"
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
        <Pane
          fallback={<HttpExchangeDetail actors={[]} state={pendingState} />}
          testId="playground-code-http-detail"
        >
          <HttpDetailPane />
        </Pane>
      }
    />
  );
}

/** PC の配置。ファイルの木、エディタ、プレビュー、下のパネル（ログ、コンソール、ネットワーク、SQL、ER 図）を並べ、仕切りで幅と高さを変える。 */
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
    <div className="min-h-0 flex-1">
      <SplitPane
        defaultSize={220}
        label="ファイルのツリーの幅"
        primary={
          <Pane fallback={sidebarFilesFallback}>
            <FilesPane sidebar />
          </Pane>
        }
        unit="px"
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
                    <EditorPane breadcrumbs />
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
                    <LogPane />
                  </Pane>
                }
                {...(sql && {
                  sql: (
                    <Pane editorFocusRing fallback={sqlFallback}>
                      <SqlPane tables="toggle" />
                    </Pane>
                  ),
                  er: (
                    <Pane fallback={erFallback}>
                      <ErPane />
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

const NARROW_PANES = ["editor", "preview", "terminal", "sql"] as const;
type NarrowPane = (typeof NARROW_PANES)[number];

/**
 * 狭い配置。ファイルの木をドロワーで出し、エディタ、プレビュー、ターミナル、SQL を下のタブで 1 つずつ全幅に出す。SQL のタブは、SQL のパネルを出すときだけ足す。
 * ターミナルのタブでは、「ターミナルの切り替え」で、ログ、コンソール、ネットワークを切り替える。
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
              <Pane editorFocusRing fallback={editorFallback}>
                <EditorPane />
              </Pane>
            ),
          },
          {
            id: "preview",
            label: "プレビュー",
            icon: PREVIEW_ICON,
            content: (
              <Pane fallback={previewFallback}>
                <PreviewPane />
              </Pane>
            ),
          },
          {
            id: "terminal",
            label: "ターミナル",
            icon: TERMINAL_ICON,
            content: (
              <BottomTabs
                consolePane={
                  <Pane fallback={consoleFallback}>
                    <ConsolePane />
                  </Pane>
                }
                http={<HttpPanes orientation={mode === "narrow" ? "vertical" : "horizontal"} />}
                initial="log"
                log={
                  <Pane fallback={terminalFallback}>
                    <LogPane />
                  </Pane>
                }
                variant="switch"
              />
            ),
          },
          ...(database
            ? [
                {
                  id: "sql",
                  label: "SQL",
                  icon: DATABASE_ICON,
                  content: (
                    <Pane editorFocusRing fallback={sqlFallback}>
                      <SqlPane tables="switch" />
                    </Pane>
                  ),
                },
              ]
            : []),
        ]}
        label="ペイン"
        leading={
          <IconButton
            data-testid="playground-code-file-picker"
            icon={FOLDER_ICON}
            label="ファイル"
            onClick={() => setDrawerOpen(true)}
          />
        }
        onSelect={(id) => setPane(NARROW_PANES.find((name) => name === id) ?? "editor")}
        placement={mode === "short" ? "start" : embedded ? "top" : "bottom"}
        selectedId={pane}
        testId="playground-code-mobile-tabs"
      />
      <FileDrawer
        description="ファイルを選ぶと、エディタで開きます"
        initialFocus='[role="treeitem"][tabindex="0"]'
        isOpen={isDrawerOpen}
        onClose={() => setDrawerOpen(false)}
        testIds={{
          drawer: "playground-code-file-drawer",
          close: "playground-code-file-drawer-close",
        }}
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
  selection.first === "sql" && panes.sql ? "sql" : "log";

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
  const [editorStatus] = useState(createEditorStatusStore);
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
        installWarning: session.installWarning,
        ...(session.database && { database: session.database }),
      }}
    >
      <Toolbar
        embedded={embedded}
        narrow={mode !== "wide"}
        session={session}
        title={!embedded && (mode === "wide" ? bandTitle : srTitle)}
      />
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

/**
 * プロジェクトを開けなかったときの案内。見つからないか、`runtimes` で選んだ実行環境で動かせないときは、一覧から開き直す案内を出す。
 * 読み込めなかったときは、ページを読み直すボタンを出す。読み込みの結果を覚えた Promise を捨てずに、最初からやり直すためである。
 */
function LoadError({ embedded, reason }: { embedded: boolean; reason: LoadFailed["reason"] }) {
  return (
    <div className="mx-auto flex w-full max-w-page min-w-0 flex-col gap-4">
      {!embedded && title}
      {reason === "unavailable" ? (
        <div
          className="flex flex-col items-start gap-3 p-3"
          data-testid="playground-code-load-failed"
        >
          <p className="text-body text-text">プロジェクトを読み込めませんでした。</p>
          <Button
            data-testid="playground-code-load-retry"
            onClick={() => window.location.reload()}
            size="XS"
          >
            読み直す
          </Button>
          <ListLink />
        </div>
      ) : (
        <div className="flex flex-col gap-2 p-3" data-testid="playground-code-not-found">
          <p className="text-body text-text">
            プロジェクトが見つかりません。プレイグラウンドの一覧から開き直してください。
          </p>
          <ListLink />
        </div>
      )}
    </div>
  );
}

function ListLink() {
  return (
    <Link data-testid="playground-code-error-list" href={PLAYGROUND_LIST_URL}>
      プレイグラウンドの一覧へ
    </Link>
  );
}

/**
 * ページの地。ペインを並べる画面は、画面の高さに収め、ペインを間を空けずに並べる（apps/playground/adr/flush-panes.md）。
 * PC の配置では、ヘッダの帯とペインで画面を埋める。狭い配置のツールのページでは、ヘッダを地の上に置く。
 * SQL のパネルだけの画面と案内の画面は、PC の配置では地の上に記事と同じ幅の列を置き、ページを縦に送る。狭い配置では、題と知らせを縁から離すために、地に余白を取る。
 * 記事に埋め込んだ狭い配置では、地を出さず、ペインの面を枠いっぱいに置く。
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
      : column && !embedded
        ? "flex h-dvh min-w-0 flex-col gap-1.5 bg-surface-ground p-1.5"
        : mode === "wide" || embedded
          ? "flex h-dvh min-w-0 flex-col bg-surface-pane"
          : "flex h-dvh min-w-0 flex-col bg-surface-ground";
  return <main className={className}>{children}</main>;
}

function Screen({ load, embedded }: { load: ScreenLoad; embedded: boolean }) {
  const mode = useLayoutMode();
  switch (load.kind) {
    case "failed":
      return (
        <CodeMain column embedded={embedded}>
          <LoadError embedded={embedded} reason={load.reason} />
        </CodeMain>
      );
    case "sql":
      return (
        <CodeMain column embedded={embedded}>
          <SqlOnlyView
            embedded={embedded}
            session={load.session}
            title={!embedded && (mode === "wide" ? title : srTitle)}
            projectName={load.projectName}
            sample={load.sample}
            nodeDatabase={load.nodeDatabase}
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
 * コードの実行環境のページ。search params の `runtimes` で、出すペインと起動する実行環境を選ぶ（apps/playground/adr/code-screen-and-runtimes.md）。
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
