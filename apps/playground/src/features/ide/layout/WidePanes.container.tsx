import { SplitPane } from "@fukuemon/ui";
import { type ReactNode, useId, useState } from "react";

import { BottomTabs } from "./BottomTabs.container";
import type { BottomCollapse } from "./useBottomCollapse";
import { EditorPane, editorFallback } from "../editor/EditorPane.container";
import { FilesToggle } from "../editor/FilesToggle.view";
import { ErPane, erFallback } from "../sql/ErPane.container";
import { FilesPane, sidebarFilesFallback } from "../files/FilesPane.container";
import { terminalFallback } from "../terminal/LogPane.container";
import { Pane } from "./Pane.container";
import { PreviewPane } from "../preview/PreviewPane.container";
import { PreviewPending } from "../preview/PreviewPending.container";
import { TerminalPane } from "../terminal/TerminalPane.container";
import { EDITOR_AREA_TEST_ID } from "../../../shared/layout/focus-editor-area";
import type { BottomTab } from "../state/selection.logic";
import { SqlPane, sqlFallback } from "../sql/SqlPane.container";
import styles from "./WidePanes.module.css";

/** 単独の画面の、ファイルの一覧の幅（px）。 */
const FILES_WIDTH = 240;
/** 記事の枠の、ファイルの一覧の幅（px）。 */
const EMBEDDED_FILES_WIDTH = 200;

// constraint: 触る端末で高さがこれ以下だと、58% では下のパネルが補助のキーの行で埋まり、ターミナルの文字が 2 行見えない
const LOW_TOUCH_QUERY = "(pointer: coarse) and (max-height: 43rem)";

/** エディタとプレビューの領域の、開いた時の高さ（%）。 */
const EDITOR_HEIGHT = 58;
/** 高さの低い触る端末の、開いた時の高さ（%）。 */
const LOW_TOUCH_EDITOR_HEIGHT = 30;

const initialEditorHeight = () =>
  globalThis.matchMedia?.(LOW_TOUCH_QUERY).matches ? LOW_TOUCH_EDITOR_HEIGHT : EDITOR_HEIGHT;

/**
 * PC の配置。ファイルの木、エディタ、プレビュー、下のパネル（ログ、コンソール、ネットワーク、ターミナル、SQL、ER 図）を並べ、仕切りで幅と高さを変える。
 * stacked は上下の配置で、上にファイルの木とエディタだけを置き、プレビューを下のパネルの先頭のタブにする。
 */
export function WidePanes({
  sql,
  initialBottom,
  embedded,
  filesOpen,
  onToggleFiles,
  stacked = false,
  narrowWidth = false,
  revealKey,
  collapse,
  onReveal,
}: {
  sql: boolean;
  initialBottom: BottomTab;
  embedded: boolean;
  /** 記事の枠で、ファイルの一覧を開いているか。単独の画面は、値にかかわらずいつも出す。 */
  filesOpen: boolean;
  onToggleFiles: () => void;
  stacked?: boolean;
  /** 枠の幅が 48rem 未満のときは true にする。ネットワークの一覧と詳細を上下に並べる。 */
  narrowWidth?: boolean;
  /** 値が変わると、下のパネルの選んだタブが段の外に隠れているときに見える位置へ送る。 */
  revealKey: number;
  /** 下のパネルを畳める配置のときだけ渡す。 */
  collapse?: BottomCollapse;
  /** 下のパネルの選んだタブを、段の中で見える位置へ送り直すときに呼ぶ。 */
  onReveal: () => void;
}) {
  const filesId = useId();
  const [editorHeight] = useState(initialEditorHeight);
  const editor = (
    <Pane editorFocusRing fallback={editorFallback} testId={EDITOR_AREA_TEST_ID}>
      <EditorPane
        breadcrumbs
        filesButton={
          embedded && <FilesToggle controls={filesId} onToggle={onToggleFiles} open={filesOpen} />
        }
      />
    </Pane>
  );
  const preview = (
    <Pane fallback={<PreviewPending />}>
      <PreviewPane />
    </Pane>
  );
  const bottom = (
    <BottomTabs
      initial={stacked ? "preview" : initialBottom}
      {...(stacked && { preview })}
      {...(narrowWidth && { orientation: "vertical" as const })}
      revealKey={revealKey}
      onReveal={onReveal}
      {...(collapse && { collapse })}
      terminal={
        <Pane fallback={terminalFallback}>
          <TerminalPane />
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
  );
  const besideFiles = (content: ReactNode) => (
    <SplitPane
      defaultSize={embedded ? EMBEDDED_FILES_WIDTH : FILES_WIDTH}
      isPrimaryHidden={embedded && !filesOpen}
      label="ファイルのツリーの幅"
      primaryId={filesId}
      primary={
        <Pane fallback={sidebarFilesFallback}>
          <FilesPane sidebar />
        </Pane>
      }
      unit="px"
      secondary={content}
    />
  );
  const overBottom = (content: ReactNode) => (
    <SplitPane
      defaultSize={editorHeight}
      isSecondaryCollapsed={collapse?.collapsed === true}
      label="ターミナルの高さ"
      orientation="vertical"
      primary={content}
      secondary={bottom}
    />
  );
  return (
    // constraint: key を分けないと、SplitPane が使い回されて、横の px の大きさが縦の % になり、下のパネルの高さが 0 になる
    <div className={styles["root"]} key={stacked ? "stacked" : "wide"}>
      {stacked
        ? overBottom(besideFiles(editor))
        : besideFiles(
            overBottom(
              <SplitPane label="エディタとプレビューの幅" primary={editor} secondary={preview} />,
            ),
          )}
    </div>
  );
}
