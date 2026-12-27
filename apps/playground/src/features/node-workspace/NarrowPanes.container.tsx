import { FileDrawer, IconButton, type PaneTabItem, PaneTabs } from "@fukuemon/ui";
import { useState } from "react";

import {
  DATABASE_ICON,
  EDITOR_ICON,
  FOLDER_ICON,
  PREVIEW_ICON,
  TERMINAL_ICON,
} from "../../shared/layout/Icons";
import type { LayoutMode } from "../../shared/layout/useLayoutMode";
import { usePaneFocus } from "../../shared/layout/usePaneFocus";
import { ToastHost } from "../../shared/notices/ToastHost";
import { BottomTabs } from "./BottomTabs.container";
import { ConsolePane, consoleFallback } from "./ConsolePane.container";
import { SelectionContext, useSelection } from "./useRuntimeContext";
import { EditorPane, editorFallback } from "./EditorPane.container";
import { FilesPane, filesFallback } from "./FilesPane.container";
import { HttpPanes } from "./HttpPanes.container";
import { LogPane, terminalFallback } from "./LogPane.container";
import { Pane } from "./Pane.container";
import { PreviewPane } from "./PreviewPane.container";
import { PreviewPending } from "./PreviewPending.container";
import type { SelectionAction } from "./selection.logic";
import { SqlPane, sqlFallback } from "./SqlPane.container";
import styles from "./NarrowPanes.module.css";

const NARROW_PANES = ["editor", "preview", "terminal", "sql"] as const;
type NarrowPane = (typeof NARROW_PANES)[number];

/**
 * 狭い配置。ファイルの木をドロワーで出し、エディタ、プレビュー、ターミナル、SQL を下のタブで 1 つずつ全幅に出す。SQL のタブは、SQL のパネルを出すときだけ足す。
 * ターミナルのタブでは、「ターミナルの切り替え」で、ログ、コンソール、ネットワークを切り替える。
 * ドロワーでファイルを選ぶと、ドロワーを閉じてエディタのタブに替える。フォルダの行は開閉だけをし、ドロワーを閉じない。
 */
export function NarrowPanes({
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
    <div className={styles["root"]} ref={rootRef}>
      <PaneTabs
        items={(
          [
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
                <Pane fallback={<PreviewPending />}>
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
          ] satisfies PaneTabItem[]
        ).map((item) => ({
          ...item,
          content: <ToastHost active={item.id === pane}>{item.content}</ToastHost>,
        }))}
        label="ペイン"
        leading={
          <IconButton
            data-element="ファイルを選ぶボタン"
            data-kind="操作"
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
        mark={{ "data-element": "下のタブ", "data-kind": "操作" }}
      />
      <FileDrawer
        description="ファイルを選ぶと、エディタで開きます"
        initialFocus='[role="treeitem"][tabindex="0"]'
        isOpen={isDrawerOpen}
        onClose={() => setDrawerOpen(false)}
        marks={{
          drawer: { "data-element": "ファイルの一覧のドロワー" },
          close: { "data-element": "ドロワーを閉じるボタン", "data-kind": "操作" },
        }}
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
