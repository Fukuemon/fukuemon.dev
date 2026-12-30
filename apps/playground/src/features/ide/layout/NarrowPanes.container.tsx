import { FileDrawer, IconButton, type PaneTabItem, PaneTabs } from "@fukuemon/ui";
import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from "react";

import {
  DATABASE_ICON,
  EDITOR_ICON,
  FOLDER_ICON,
  LOG_ICON,
  PREVIEW_ICON,
  TERMINAL_ICON,
} from "../../../shared/layout/Icons";
import { typingStore, useTyping } from "../../../shared/layout/typing";
import type { LayoutMode } from "../../../shared/layout/useLayoutMode";
import { SelectionContext, useSelection } from "../state/useRuntimeContext";
import { EditorPane, editorFallback } from "../editor/EditorPane.container";
import { FilesPane, filesFallback } from "../files/FilesPane.container";
import { terminalFallback } from "../terminal/LogPane.container";
import { LogGroup } from "./LogGroup.container";
import { Pane } from "./Pane.container";
import { PreviewPane } from "../preview/PreviewPane.container";
import { PreviewPending } from "../preview/PreviewPending.container";
import type { SelectionAction } from "../state/selection.logic";
import { SqlPane, sqlFallback } from "../sql/SqlPane.container";
import { TerminalPane } from "../terminal/TerminalPane.container";
import styles from "./NarrowPanes.module.css";

const NARROW_PANES = ["editor", "preview", "log", "terminal", "sql"] as const;
/** 狭い配置で 1 つずつ全幅に出すペインの名前。`sql` のタブは、NarrowPanes の database が true のときだけ出る。 */
export type NarrowPane = (typeof NARROW_PANES)[number];

/**
 * ファイルのボタンにフォーカスを移す関数を返す。ボタンのある帯を隠している間は、帯が戻ってから移す。
 * それまでにほかの要素がフォーカスを受けたら移さない。
 */
function useFocusAfterBand(rootRef: RefObject<HTMLDivElement | null>, hidden: boolean) {
  const waiting = useRef(false);
  const focusPicker = useCallback(() => {
    rootRef.current
      ?.querySelector<HTMLElement>('[data-testid="playground-code-file-picker"]')
      ?.focus();
  }, [rootRef]);
  useEffect(() => {
    const cancel = () => {
      waiting.current = false;
    };
    document.addEventListener("focusin", cancel);
    return () => document.removeEventListener("focusin", cancel);
  }, []);
  useEffect(() => {
    if (hidden || !waiting.current) return;
    waiting.current = false;
    if (document.hasFocus() && document.activeElement === document.body) focusPicker();
  }, [hidden, focusPicker]);
  return useCallback(() => {
    if (typingStore.getSnapshot().hideFileTabs) waiting.current = true;
    else focusPicker();
  }, [focusPicker]);
}

/**
 * 狭い配置。ファイルの木をドロワーで出し、エディタ、プレビュー、ログ、ターミナル、SQL を下のタブで 1 つずつ全幅に出す。SQL のタブは、SQL のパネルを出すときだけ足す。
 * ログのタブでは、ログ、コンソール、ネットワークを切り替える。
 * ドロワーでファイルを選ぶと、ドロワーを閉じてエディタのタブに替える。フォルダの行は開閉だけをし、ドロワーを閉じない。
 */
export function NarrowPanes({
  mode,
  embedded,
  database,
  pane,
  onSelectPane,
  footer,
  controlled = false,
  actionsInFrame = false,
  rootRef,
  focusEditor,
}: {
  mode: Exclude<LayoutMode, "wide">;
  embedded: boolean;
  database: boolean;
  pane: NarrowPane;
  onSelectPane: (pane: NarrowPane) => void;
  /** 選んでいるペインの下に置く状態の行。 */
  footer: ReactNode;
  /** 記事のバーがペインを切り替えるときは true にする。タブの帯を出さない。 */
  controlled?: boolean;
  /** 記事のバーがペインを切り替える間も「保存」を出すときは true にする。 */
  actionsInFrame?: boolean;
  /** ペインを囲む要素に付ける ref。呼ぶ側が、ペインへフォーカスを移すのに使う。 */
  rootRef: RefObject<HTMLDivElement | null>;
  focusEditor: () => void;
}) {
  const { selection, dispatch } = useSelection();
  const [isDrawerOpen, setDrawerOpen] = useState(false);
  const { typing, hideFileTabs } = useTyping();
  const focusFilePicker = useFocusAfterBand(rootRef, hideFileTabs);
  const hideTabs = controlled || typing;
  const dispatchInDrawer = (action: SelectionAction) => {
    dispatch(action);
    if (action.type === "select-item" && action.isFile) {
      setDrawerOpen(false);
      onSelectPane("editor");
      focusEditor();
    }
  };
  return (
    <div
      className={hideTabs ? `${styles["root"]} ${styles["compact"]}` : styles["root"]}
      data-narrow-layout
      ref={rootRef}
    >
      <PaneTabs
        footer={footer}
        items={
          [
            {
              id: "editor",
              label: "エディタ",
              // constraint: 帯が無いときのパネルの名前が、中のエディタの区画の「エディタ」と重ならないようにする
              regionLabel: "エディタのペイン",
              icon: EDITOR_ICON,
              content: (
                <Pane editorFocusRing fallback={editorFallback}>
                  <EditorPane
                    saveButton={!controlled || actionsInFrame}
                    // constraint: 低い面で中身がペインを超えると、入力でブラウザがペインを送り、指で戻せないままファイルのタブが隠れる
                    minBodyHeight={hideTabs || embedded ? "none" : "default"}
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
              content: <LogGroup orientation={mode === "narrow" ? "vertical" : "horizontal"} />,
            },
            {
              id: "terminal",
              label: "ターミナル",
              icon: TERMINAL_ICON,
              content: (
                <Pane fallback={terminalFallback}>
                  <TerminalPane />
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
        placement={hideTabs ? "none" : mode === "short" ? "start" : embedded ? "top" : "bottom"}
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
          requestAnimationFrame(focusFilePicker);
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
