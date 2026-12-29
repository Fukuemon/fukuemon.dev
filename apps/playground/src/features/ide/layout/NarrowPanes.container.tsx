import { FileDrawer, IconButton, type PaneTabItem, PaneTabs } from "@fukuemon/ui";
import { type ReactNode, useState } from "react";

import {
  DATABASE_ICON,
  EDITOR_ICON,
  FOLDER_ICON,
  LOG_ICON,
  PREVIEW_ICON,
  TERMINAL_ICON,
} from "../../../shared/layout/Icons";
import type { LayoutMode } from "../../../shared/layout/useLayoutMode";
import { usePaneFocus } from "../../../shared/layout/usePaneFocus";
import { BottomTabs } from "./BottomTabs.container";
import { ConsolePane, consoleFallback } from "../devtools/ConsolePane.container";
import { SelectionContext, useSelection } from "../state/useRuntimeContext";
import { EditorPane, editorFallback } from "../editor/EditorPane.container";
import { FilesPane, filesFallback } from "../files/FilesPane.container";
import { HttpPanes } from "./HttpPanes.container";
import { LogPane, terminalFallback } from "../terminal/LogPane.container";
import { Pane } from "./Pane.container";
import { PreviewPane } from "../preview/PreviewPane.container";
import { PreviewPending } from "../preview/PreviewPending.container";
import type { SelectionAction } from "../state/selection.logic";
import { SqlPane, sqlFallback } from "../sql/SqlPane.container";
import { TerminalPane } from "../terminal/TerminalPane.container";
import styles from "./NarrowPanes.module.css";

const NARROW_PANES = ["editor", "preview", "log", "terminal", "sql"] as const;
export type NarrowPane = (typeof NARROW_PANES)[number];

/**
 * 狭い配置。ファイルの木をドロワーで出し、エディタ、プレビュー、ログ、ターミナル、SQL を下のタブで 1 つずつ全幅に出す。SQL のタブは、SQL のパネルを出すときだけ足す。
 * ターミナルのタブでは、「ターミナルの切り替え」で、コンソール、ネットワーク、ターミナルを切り替える。
 * ドロワーでファイルを選ぶと、ドロワーを閉じてエディタのタブに替える。フォルダの行は開閉だけをし、ドロワーを閉じない。
 */
export function NarrowPanes({
  mode,
  embedded,
  database,
  pane,
  onSelectPane,
  footer,
}: {
  mode: Exclude<LayoutMode, "wide">;
  embedded: boolean;
  database: boolean;
  pane: NarrowPane;
  onSelectPane: (pane: NarrowPane) => void;
  /** 選んでいるペインの下に置く状態の行。 */
  footer: ReactNode;
}) {
  const { selection, dispatch } = useSelection();
  const [isDrawerOpen, setDrawerOpen] = useState(false);
  const { rootRef, focusEditor } = usePaneFocus();
  const dispatchInDrawer = (action: SelectionAction) => {
    dispatch(action);
    if (action.type === "select-item" && action.isFile) {
      setDrawerOpen(false);
      onSelectPane("editor");
      focusEditor();
    }
  };
  return (
    <div className={styles["root"]} ref={rootRef}>
      <PaneTabs
        footer={footer}
        items={
          [
            {
              id: "editor",
              label: "エディタ",
              icon: EDITOR_ICON,
              content: (
                <Pane editorFocusRing fallback={editorFallback}>
                  <EditorPane
                    filesButton={
                      <IconButton
                        data-element="ファイルを選ぶボタン"
                        data-kind="操作"
                        data-testid="playground-code-file-picker"
                        density="compact"
                        icon={FOLDER_ICON}
                        label="ファイル"
                        onClick={() => setDrawerOpen(true)}
                      />
                    }
                  />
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
              id: "log",
              label: "ログ",
              icon: LOG_ICON,
              content: (
                <Pane fallback={terminalFallback}>
                  <LogPane />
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
                  initial="terminal"
                  terminal={
                    <Pane fallback={terminalFallback}>
                      <TerminalPane />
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
        }
        label="ペイン"
        onSelect={(id) => onSelectPane(NARROW_PANES.find((name) => name === id) ?? "editor")}
        placement={mode === "short" ? "start" : embedded ? "top" : "bottom"}
        selectedId={pane}
        testId="playground-code-mobile-tabs"
        mark={{ "data-element": "下のタブ", "data-kind": "操作" }}
      />
      <FileDrawer
        description="ファイルを選ぶと、エディタで開きます"
        initialFocus='[role="treeitem"][tabindex="0"]'
        isOpen={isDrawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          // constraint: 開いた時のボタンは、最後のタブが消えると作り直されるので、閉じた後にある方へ移す
          requestAnimationFrame(() => {
            rootRef.current
              ?.querySelector<HTMLElement>('[data-testid="playground-code-file-picker"]')
              ?.focus();
          });
        }}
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
