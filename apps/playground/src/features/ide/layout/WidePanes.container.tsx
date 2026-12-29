import { SplitPane } from "@fukuemon/ui";
import { useId, useState } from "react";

import { BottomTabs } from "./BottomTabs.container";
import { ConsolePane, consoleFallback } from "../devtools/ConsolePane.container";
import { EditorPane, editorFallback } from "../editor/EditorPane.container";
import { FilesToggle } from "../editor/FilesToggle.view";
import { ErPane, erFallback } from "../sql/ErPane.container";
import { FilesPane, sidebarFilesFallback } from "../files/FilesPane.container";
import { HttpPanes } from "./HttpPanes.container";
import { LogPane, terminalFallback } from "../terminal/LogPane.container";
import { Pane } from "./Pane.container";
import { PreviewPane } from "../preview/PreviewPane.container";
import { PreviewPending } from "../preview/PreviewPending.container";
import { TerminalPane } from "../terminal/TerminalPane.container";
import type { BottomTab } from "../state/selection.logic";
import { SqlPane, sqlFallback } from "../sql/SqlPane.container";
import styles from "./WidePanes.module.css";

/** 単独の画面の、ファイルの一覧の幅（px）。 */
const FILES_WIDTH = 240;
/** 記事の枠の、ファイルの一覧の幅（px）。 */
const EMBEDDED_FILES_WIDTH = 200;

// constraint: 触る端末で高さがこれ以下だと、58% では下のパネルが補助のキーの行で埋まり、ターミナルの文字が 2 行見えない
const LOW_TOUCH_QUERY = "(pointer: coarse) and (max-height: 41.24rem)";

/** エディタとプレビューの領域の、開いた時の高さ（%）。 */
const EDITOR_HEIGHT = 58;
/** 高さの低い触る端末の、開いた時の高さ（%）。 */
const LOW_TOUCH_EDITOR_HEIGHT = 35;

const initialEditorHeight = () =>
  globalThis.matchMedia?.(LOW_TOUCH_QUERY).matches ? LOW_TOUCH_EDITOR_HEIGHT : EDITOR_HEIGHT;

/** PC の配置。ファイルの木、エディタ、プレビュー、下のパネル（ログ、コンソール、ネットワーク、ターミナル、SQL、ER 図）を並べ、仕切りで幅と高さを変える。 */
export function WidePanes({
  sql,
  initialBottom,
  embedded,
  filesOpen,
  onToggleFiles,
}: {
  sql: boolean;
  initialBottom: BottomTab;
  embedded: boolean;
  /** 記事の枠で、ファイルの一覧を開いているか。単独の画面は、値にかかわらずいつも出す。 */
  filesOpen: boolean;
  onToggleFiles: () => void;
}) {
  const filesId = useId();
  const [editorHeight] = useState(initialEditorHeight);
  return (
    <div className={styles["root"]}>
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
        secondary={
          <SplitPane
            defaultSize={editorHeight}
            label="端末の高さ"
            orientation="vertical"
            primary={
              <SplitPane
                label="エディタとプレビューの幅"
                primary={
                  <Pane editorFocusRing fallback={editorFallback}>
                    <EditorPane
                      breadcrumbs
                      filesButton={
                        embedded && (
                          <FilesToggle
                            controls={filesId}
                            onToggle={onToggleFiles}
                            open={filesOpen}
                          />
                        )
                      }
                    />
                  </Pane>
                }
                secondary={
                  <Pane fallback={<PreviewPending />}>
                    <PreviewPane />
                  </Pane>
                }
              />
            }
            secondary={
              <BottomTabs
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
            }
          />
        }
      />
    </div>
  );
}
